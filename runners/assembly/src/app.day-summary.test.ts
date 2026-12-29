import { afterEach, beforeEach, describe, expect, it, jest } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DaySummarySqliteRepo } from '@polis/be-reports';
import { SystemCaller, Trace, UserCaller } from 'dmg-core';
import { FeedEndpoint, MemoryFeed } from 'dmg-core/app';
import {
  AwaitingBus,
  expectOk,
  MemoryLogger,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';

// Итог дня приложением целиком: задание, соседние модули и файлы настоящие,
// модель — поддельный сервис. Каждый шаг — новое приложение.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 5:00 по Asia/Oral 11 января. */
const DAWN = Date.UTC(2027, 0, 11);
const LEADER = testUuid('leader');
const people = [person({ uuid: LEADER, name: 'Вера', telegramId: 1 })];
/** Слова людей и модели: в журнале операций им не место. */
const [DONE, NEXT, RETOLD] = ['Описали возврат', 'Приняли чек', 'Всё вместе'];

const dir = useTempDir('app-day-summary-');
let model: Bun.Server<undefined>;
let bodies: Record<string, unknown>[];
let now: number;
let users: ConstructorParameters<typeof App>[0]['users'];
beforeEach(() => {
  [now, bodies, users] = [DAWN + HOUR, [], { people }];
  model = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (req) => {
      bodies.push((await req.json()) as Record<string, unknown>);
      const content = JSON.stringify({ text: RETOLD, people: [], drop: [] });
      return Response.json({ choices: [{ message: { content } }] });
    },
  });
});
afterEach(async () => {
  jest.useRealTimers();
  await model.stop(true);
});

/** Приложение-хозяин компании; ему и весть. */
const OWNER = 'u7-dev';
type Notice = { readonly name: string; readonly payload: object };
/** Шина приложений; не названа — вестей нет. */
let feedUrl: string | undefined;
afterEach(() => {
  feedUrl = undefined;
});

const app = () =>
  new App(
    {
      ...{ mode: 'test', dataDir: dir().path, users },
      ...(feedUrl && { feedUrl }),
      model: { url: `http://127.0.0.1:${model.port}`, name: 'm', key: 'k' },
    },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => now },
  );
const leader = new UserCaller({ uuid: LEADER });
/** Приложение само, без человека. */
const owner = new SystemCaller<{ uuid: string }>({
  ...{ module: 'work', kind: 'job', name: 'weeks' },
});
const act = async <T = object>(
  path: string,
  input: object,
  by: UserCaller<{ uuid: string }> | typeof owner = leader,
) => {
  const [module = '', uc = ''] = path.split('.');
  const channel = { name: OWNER };
  const requestId = crypto.randomUUID();
  const trace = Trace.fromRequest({ requestId, channel });
  const res = app().dispatchByName(module, { uc, input }, by, trace);
  return expectOk(await res) as T;
};
const jobs = async () => {
  const { collectDaySummaries: res } = await app().runJobs();
  if (!res) throw new Error('задания итога нет');
  return expectOk(res);
};
const last = async (polisId: string) =>
  (
    await new DaySummarySqliteRepo(dir().file('reports.db')).findLastOfPolis(
      polisId,
    )
  )?.snapshot();
const logs = () =>
  readdirSync(dir().file('oplog'))
    .map((name) => readFileSync(join(dir().file('oplog'), name)).toString())
    .join('\n');

let company: string;
let goal: string;
/** Компания с целью; проход, с которого собирают; два отчёта за день. */
beforeEach(async () => {
  const about = { leaderId: LEADER, basis: 'Решили', ownerApp: OWNER };
  const input = { name: 'Мастерская', ...about };
  const made = await act<{ polisId: string }>('polis.registerPolis', input);
  company = made.polisId;
  const { projectId: goalId } = await act<{ projectId: string }>(
    'projects.createProject',
    { polisId: company, name: 'Оплата', result: 'Есть', managerId: LEADER },
  );
  goal = goalId;
  await jobs();
  for (const text of [DONE, NEXT]) {
    const about = { polisId: company, goalId, day: '2027-01-11' };
    await act('reports.writeReport', {
      ...{ reportId: testUuid(text), ...about, text },
    });
  }
  now = DAWN + DAY;
});

describe('App: итог дня', () => {
  it('О65: собран; в журнале операций — прогон, но не слова; второй прогон пуст', async () => {
    expect((await jobs()).failed).toBe(0);
    const summary = await last(company);
    expect(summary).toMatchObject({
      ...{ day: '2027-01-11', made: 'model', model: 'm' },
      words: { text: RETOLD },
    });
    expect(summary?.entered).toHaveLength(2);
    expect(logs()).toContain('collectDaySummaries');
    for (const words of [DONE, NEXT, RETOLD]) {
      expect(logs()).not.toContain(words);
    }
    expect(await jobs()).toEqual({ processed: 0, failed: 0 });
    expect(bodies).toHaveLength(1);
  });

  it('О65: читают итог — слов нет и в журнале чтений', async () => {
    await jobs();
    const days = { from: '2027-01-11', to: '2027-01-11' };
    const read = { polisId: company, ...days };
    const { summaries } = await act<{
      summaries: { id: string; words: { text: string } }[];
    }>('reports.listDaySummaries', read);
    expect(summaries.map(({ words }) => words.text)).toEqual([RETOLD, RETOLD]);
    const summaryId = summaries[0]?.id;
    const { entered } = await act<{ entered: { words: { text: string } }[] }>(
      'reports.listSummaryEntries',
      { summaryId },
    );
    expect(entered.map(({ words }) => words.text).toSorted()).toEqual(
      [DONE, NEXT].toSorted(),
    );
    for (const words of [DONE, NEXT, RETOLD]) {
      expect(logs()).not.toContain(words);
    }
  });

  it('О124: присланная неделя в день не попала, и прежние чтения её не знают', async () => {
    const WEEK = 'Рассказ о неделе';
    const days = { from: '2027-01-05', to: '2027-01-11' };
    for (const about of [
      {},
      { goalId: goal },
      { goalId: goal, personId: LEADER },
    ]) {
      const reportId = crypto.randomUUID();
      const week = {
        reportId,
        polisId: company,
        ...about,
        ...days,
        text: WEEK,
      };
      const res = await act('reports.recordAppWeek', week, owner);
      expect(res).toEqual({ recorded: true });
    }
    await jobs();
    expect((await last(company))?.entered).toHaveLength(2);
    expect(JSON.stringify(bodies)).toContain(DONE);
    expect(JSON.stringify(bodies)).not.toContain(WEEK);
    for (const [path, place] of [
      ['reports.listReports', { polisId: company, timeZone: 'Asia/Oral' }],
      ['reports.listReports', { goalId: goal, timeZone: 'Asia/Oral' }],
      [
        'reports.listPersonReports',
        { personId: LEADER, timeZone: 'Asia/Oral' },
      ],
      ['reports.listDaySummaries', { polisId: company }],
    ] as const) {
      const said = JSON.stringify(await act(path, { ...place, ...days }));
      expect([path, said.length > 100]).toEqual([path, true]);
      expect(said).not.toContain(WEEK);
    }
    expect(logs()).toContain('recordAppWeek');
    expect(logs()).not.toContain(WEEK);
  });

  it('О72: весть хозяину компании — через шину, без слов; в журнал событий не идёт', async () => {
    const feed = new MemoryFeed({ clock: Date.now });
    const { handle } = new FeedEndpoint({ feed, logger: new MemoryLogger() });
    const bus = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: handle });
    feedUrl = `http://127.0.0.1:${bus.port}`;
    const heardBy = async (name: string) => {
      const page = await feed.from('polis').read(name, null);
      if (page.kind === 'lost') throw new Error('журнал потерян');
      return page.events.map(({ envelope }) => envelope as Notice);
    };
    await jobs();
    const stop = app().startSending();
    try {
      for (let tries = 0; tries < 200; tries += 1) {
        if ((await heardBy(OWNER).catch(() => [])).length > 0) break;
        await Bun.sleep(50);
      }
      const summary = await last(company);
      const about = { app: OWNER, polisId: company, day: '2027-01-11' };
      expect(await heardBy(OWNER)).toMatchObject([
        {
          name: 'reports.companyDay.summaryReady',
          payload: {
            ...{ ...about, summaryId: summary?.uuid },
            ...{ from: DAWN, to: DAWN + DAY },
          },
        },
      ]);
      expect(await heardBy('open-school')).toEqual([]);
      const events = readFileSync(dir().file('events.json')).toString();
      expect(events).not.toContain('summaryReady');
    } finally {
      await stop?.();
      await bus.stop(true);
    }
  });

  it('О75: модели сказано думать недолго', async () => {
    await jobs();
    expect(bodies.map((body) => body.reasoning_effort)).toEqual(['low']);
  });

  it('сервис людей молчит — итог собран: имена ему не нужны', async () => {
    const silent = Bun.serve({
      ...{ hostname: '127.0.0.1', port: 0 },
      fetch: () => new Response('', { status: 503 }),
    });
    users = {
      url: `http://127.0.0.1:${silent.port}`,
      ...{ app: 'polis', copy: dir().file('users-copy.json') },
    };
    try {
      expect((await jobs()).failed).toBe(0);
      expect((await last(company))?.words.text).toBe(RETOLD);
    } finally {
      await silent.stop(true);
    }
  });

  it('по расписанию — через минуты после запуска; остановка модель не ждёт', async () => {
    const asked = Promise.withResolvers<void>();
    model.reload({
      fetch: () => {
        asked.resolve();
        return new Promise<Response>(() => {});
      },
    });
    jest.useFakeTimers();
    const stop = app().startJobs();
    // Таймер взводят, прочитав историю: ждём оборотами цикла событий.
    for (let i = 0; i < 100; i++) await Bun.file(dir().path).exists();
    jest.advanceTimersByTime(5 * 60_000);
    jest.useRealTimers();
    await asked.promise;
    await stop();
    expect(await last(company)).toBeUndefined();
  });
});
