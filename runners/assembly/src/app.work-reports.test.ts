import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import type { ListReportsUcDef } from '@polis/domain/reports/contract';
import { type OutputOf, UserCaller } from 'dmg-core';
import {
  AwaitingBus,
  expectOk,
  MemoryLogger,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import * as v from 'valibot';
import { App } from './app';

// Где видна работа, когда дело сменило полис: приложение целиком, данные на
// диске. Каждый шаг — новое приложение, как новый процесс.

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/** 11 января, 9:00 UTC. */
const T0 = Date.UTC(2027, 0, 11, 9);
const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
const people = [
  person({ uuid: LEADER, name: 'Нурболат', telegramId: 1001 }),
  person({ uuid: VERA, name: 'Вера', telegramId: 1002 }),
];
const basis = 'так решили';

const dir = useTempDir('app-work-reports-');
let model: Bun.Server<undefined>;
let now: number;
beforeEach(() => {
  now = T0;
  model = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => {
      const content = JSON.stringify({ topic: 'Вход', phrase: 'Войти можно' });
      return Response.json({ choices: [{ message: { content } }] });
    },
  });
});
afterEach(() => model.stop(true));

const app = () =>
  new App(
    {
      ...{ mode: 'test', dataDir: dir().path, users: { people } },
      model: { url: `http://127.0.0.1:${model.port}`, name: 'm', key: 'k' },
    },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => now },
  );
const act = async <T = object>(path: string, input: object, uuid = LEADER) => {
  const [module = '', uc = ''] = path.split('.');
  const by = new UserCaller({ uuid });
  const res = app().dispatchByName(module, { uc, input }, by, testTrace());
  return expectOk(await res) as T;
};

const register = async (name: string) => {
  const input = { name, leaderId: LEADER, basis };
  return (await act<{ polisId: string }>('polis.registerPolis', input)).polisId;
};
const found = async (parentId: string, name: string) => {
  const place = { parentId, kind: 'project', name, leaderId: LEADER, basis };
  return (await act<{ polisId: string }>('polis.foundPolis', place)).polisId;
};
/** У проекта со своим полисом руководителя не называют: он у полиса. */
const create = async (input: {
  polisId: string;
  ownPolisId?: string;
  name?: string;
}) => {
  const manager = input.ownPolisId ? {} : { managerId: LEADER };
  const plan = { name: 'сайт', result: 'Есть', ...manager, ...input };
  return (await act<{ projectId: string }>('projects.createProject', plan))
    .projectId;
};

/** Сессия по делу: десять минут работы с `now`, затихла и записана. */
const work = async (session: string, address: string, uuid = LEADER) => {
  const cwd = '/w/site';
  const line = (minute: number, fields: object) =>
    `${JSON.stringify({
      ...{ uuid: `${session}-${minute}`, cwd },
      timestamp: new Date(now + minute * 60_000).toISOString(),
      ...fields,
    })}\n`;
  const human = { type: 'user', origin: { kind: 'human' } };
  const input = { file_path: `${cwd}/a.ts` };
  const content = [{ type: 'tool_use', name: 'Edit', input }];
  const text = [
    line(0, { ...human, message: { content: 'почини вход' } }),
    line(10, { type: 'assistant', message: { content } }),
    line(11, { ...human, message: { content: 'спасибо' } }),
  ].join('');
  now += HOUR / 2;
  const part = {
    ...{ agent: 'claude-code', session, file: `${session}.jsonl` },
    ...{ from: 0, text, projects: [{ dir: cwd, project: address }] },
  };
  await act('artifacts.acceptSessionPart', part, uuid);
  now += HOUR;
  await app().runJobs();
  now += DAY;
};

type Entry = OutputOf<typeof ListReportsUcDef>['entries'][number];
/** Что видно: вид, день, полис и дело; `personId` — срез человека. */
const seen = async (place: object) => {
  const days = { from: '2027-01-01', to: '2027-02-01', timeZone: 'UTC' };
  const input = { ...place, ...days };
  const uc = 'personId' in place ? 'listPersonReports' : 'listReports';
  const { entries } = await act<{ entries: Entry[] }>(`reports.${uc}`, input);
  return entries.map(({ kind, day, polis, goal }) => [
    ...[kind, day.slice(-2), polis.polisId, goal?.projectId],
  ]);
};

/**
 * Запись, какой её ждёт приложение на теге `v0.17.0`: копия схемы ответа,
 * `platform/domain/src/reports/report/report-entry.ts` того тега.
 */
const OldPerson = v.object({
  personId: v.pipe(v.string(), v.uuid()),
  name: v.optional(v.string()),
});
const OldEdition = {
  text: v.string(),
  people: v.optional(
    v.array(v.object({ person: OldPerson, text: v.string() })),
  ),
  at: v.number(),
};
const OldEntries = v.object({
  entries: v.array(
    v.object({
      ...{ kind: v.string(), id: v.pipe(v.string(), v.uuid()) },
      ...{ day: v.pipe(v.string(), v.isoDate()), at: v.number() },
      ...{ person: v.optional(OldPerson), by: v.optional(OldPerson) },
      app: v.optional(v.string()),
      polis: v.object({ polisId: v.string(), name: v.string() }),
      goal: v.optional(v.object({ projectId: v.string(), name: v.string() })),
      task: v.optional(v.object({ text: v.string() })),
      words: v.optional(
        v.object({
          ...OldEdition,
          previous: v.optional(v.array(v.object(OldEdition))),
        }),
      ),
      erasedAt: v.optional(v.number()),
    }),
  ),
});

describe('App: работа идёт за делом', () => {
  it('О22, О33: цель передали — работа у нового полиса, отчёт у прежнего; по цели всё', async () => {
    const [was, next] = [await register('u7-dev'), await register('gis')];
    const goalId = await create({ polisId: was });
    await work('s-1', 'u7-dev/сайт');
    const report = { reportId: testUuid('report'), text: 'Созвонились' };
    const at = { polisId: was, goalId, day: '2027-01-11' };
    await act('reports.writeReport', { ...report, ...at });
    const [before, told] = [
      ['work', '11', was, goalId],
      ['report', '11', was, goalId],
    ];
    expect(await seen({ polisId: was })).toEqual([before, told]);

    const move = { projectId: goalId, polisId: next, reason: basis };
    await act('projects.transferProject', move);

    const after = ['work', '11', next, goalId];
    expect(await seen({ polisId: was })).toEqual([told]);
    expect(await seen({ polisId: next })).toEqual([after]);
    expect(await seen({ goalId })).toEqual([after, told]);
  });

  it('О23: цели дали свой полис — в нём работа до и после, у родителя нет', async () => {
    const company = await register('u7-dev');
    const goalId = await create({ polisId: company });
    await work('s-1', 'u7-dev/сайт');
    const own = await found(company, 'Заказ');
    const given = { projectId: goalId, ownPolisId: own, reason: basis };
    await act('projects.giveOwnPolis', given);
    await work('s-2', 'u7-dev/сайт');

    const all = [
      ['work', '11', own, goalId],
      ['work', '12', own, goalId],
    ];
    expect(await seen({ polisId: own })).toEqual(all);
    expect(await seen({ goalId })).toEqual(all);
    expect(await seen({ polisId: company })).toEqual([]);
  });

  it('О28: проект стал подразделением и снова проектом — видна работа обоих дел', async () => {
    const company = await register('u7-dev');
    const own = await found(company, 'Школа');
    const first = await create({ polisId: company, ownPolisId: own });
    await work('s-1', 'u7-dev/сайт');
    const change = { polisId: own, basis };
    await act('projects.changePolisKind', { ...change, kind: 'department' });
    const again = { ...change, kind: 'project', result: 'Выпуск' };
    const { projectId: second } = await act<{ projectId: string }>(
      ...(['projects.changePolisKind', again] as const),
    );
    await work('s-2', 'u7-dev/Школа');

    expect(await seen({ polisId: own })).toEqual([
      ['work', '11', own, first],
      ['work', '12', own, second],
    ]);
    expect(await seen({ polisId: company })).toEqual([]);
    expect(await seen({ goalId: first })).toHaveLength(1);
  });
});

describe('App: срез по человеку', () => {
  it('О24, О25, О33: всё его из всех полисов; цель передана, полис закрыт, сам он вышел', async () => {
    const [was, next] = [await register('u7-dev'), await register('gis')];
    const member = { personId: VERA, voice: false, basis };
    for (const polisId of [was, next]) {
      await act('polis.acceptMember', { ...member, polisId });
    }
    const goalId = await create({ polisId: was });
    const own = await found(next, 'Заказ');
    const place = { polisId: next, ownPolisId: own, name: 'заказ' };
    const order = await create(place);

    await work('s-1', 'u7-dev/сайт', VERA);
    const at = { polisId: was, goalId, day: '2027-01-11' };
    const mine = { reportId: testUuid('report'), text: 'Созвонились', ...at };
    await act('reports.writeReport', mine, VERA);
    await work('s-2', 'gis/заказ', VERA);
    // Те же дни и места, другой человек.
    await work('s-3', 'u7-dev/сайт');
    const his = { ...mine, reportId: testUuid('his') };
    await act('reports.writeReport', his);
    // Поручение Веры закрыл руководитель: труд её.
    const task = { taskId: testUuid('task'), polisId: was, goalId };
    const given = { ...task, text: 'Собрать макет', assigneeId: VERA };
    await act('projects.createTask', given);
    await act('projects.completeTask', { taskId: task.taskId });

    const move = { projectId: goalId, polisId: next, reason: basis };
    await act('projects.transferProject', move);
    const done = { projectId: order, words: 'Сдан' };
    await act('projects.completeProject', done);
    const gone = { polisId: was, personId: VERA, basis };
    await act('polis.excludeMember', gone);

    expect(await seen({ personId: VERA })).toEqual([
      ['work', '11', next, goalId],
      ['report', '11', was, goalId],
      ['work', '12', own, order],
      ['task', '14', was, goalId],
    ]);
    expect(await seen({ personId: LEADER })).toEqual([
      ['report', '11', was, goalId],
      ['work', '13', next, goalId],
    ]);
    expect(await seen({ personId: testUuid('no one') })).toEqual([]);
  });
});

describe('App: прежний тег', () => {
  it('О26: v0.17.0 читает ответ с работой, и со скрытой', async () => {
    const polisId = await register('u7-dev');
    const goalId = await create({ polisId });
    const at = { polisId, day: '2027-01-10', text: 'Созвонились' };
    const reportId = testUuid('report');
    await act('reports.writeReport', { reportId, ...at });
    await work('s-1', 'u7-dev/сайт');
    const days = { from: '2027-01-01', to: '2027-02-01', timeZone: 'UTC' };
    const old = async () => {
      const answer = await act('reports.listReports', { polisId, ...days });
      const sent = JSON.parse(JSON.stringify(answer));
      return v.parse(OldEntries, sent).entries;
    };

    const [report, done, ...rest] = await old();
    expect(rest).toEqual([]);
    expect(report).toMatchObject({ kind: 'report', id: reportId });
    const goal = { projectId: goalId, name: 'сайт' };
    const words = { text: 'Войти можно' };
    expect(done).toMatchObject({ kind: 'work', goal, words });
    expect(done).not.toHaveProperty('work');

    await act('labor.hideWork', { workId: done?.id });
    const [, hidden] = await old();
    expect(hidden).toMatchObject({ kind: 'work', erasedAt: now });
    expect(hidden).not.toHaveProperty('words');
  });
});
