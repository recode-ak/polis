import { afterEach, beforeEach, describe, expect, it, jest } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DaySummarySqliteRepo } from '@polis/be-reports';
import { UserCaller } from 'dmg-core';
import {
  AwaitingBus,
  expectOk,
  MemoryLogger,
  testTrace,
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

const app = () =>
  new App(
    {
      ...{ mode: 'test', dataDir: dir().path, users },
      model: { url: `http://127.0.0.1:${model.port}`, name: 'm', key: 'k' },
    },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => now },
  );
const act = async <T = object>(path: string, input: object) => {
  const [module = '', uc = ''] = path.split('.');
  const by = new UserCaller({ uuid: LEADER });
  const res = app().dispatchByName(module, { uc, input }, by, testTrace());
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
/** Компания с целью; проход, с которого собирают; два отчёта за день. */
beforeEach(async () => {
  const input = { name: 'Мастерская', leaderId: LEADER, basis: 'Решили' };
  const made = await act<{ polisId: string }>('polis.registerPolis', input);
  company = made.polisId;
  const { projectId: goalId } = await act<{ projectId: string }>(
    'projects.createProject',
    { polisId: company, name: 'Оплата', result: 'Есть', managerId: LEADER },
  );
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
