import { expect, it } from 'bun:test';
import { TaskAr, type TaskArDef } from '@polis/domain/projects';
import { ok, type StateOf } from 'dmg-core';
import { VersionConflict } from 'dmg-core/app';
import { expectOk, RepoContract, testUuid, useTempDir } from 'dmg-core/testing';
import type { TaskRepo } from '../task/task.repo';
import { TaskRepoFake } from '../task/task.repo.fake';
import { TaskJsonRepo } from './task.json-repo';
import { TaskMemoryRepo } from './task.memory-repo';

const [VERA, OLEG] = [testUuid('vera'), testUuid('oleg')];
const POLIS = testUuid('polis');
const T0 = Date.UTC(2026, 11, 28);
const [U1, U2, U3, U4] = [testUuid(1), testUuid(2), testUuid(3), testUuid(4)];

const GOAL = { projectId: testUuid('goal'), name: 'Сайт' };
const OTHER = testUuid('other-polis');

const create = (
  uuid: string,
  at = T0,
  assigneeId = OLEG,
  place: { polisId?: string; goal?: typeof GOAL } = {},
) =>
  expectOk(
    TaskAr.create(
      { uuid, polisId: POLIS, text: 'Позвонить', assigneeId, ...place },
      VERA,
      at,
    ),
  );

/** Поставил не Вера. */
const by = (authorId: string, uuid: string) => {
  const content = { uuid, polisId: POLIS, text: 'Позвонить' };
  const input = { ...content, assigneeId: VERA };
  return expectOk(TaskAr.create(input, authorId, T0));
};

const done = (
  uuid: string,
  at = T0,
  place: Parameters<typeof create>[3] = {},
) => {
  const task = create(uuid, at, OLEG, place);
  expectOk(task.complete(OLEG, at));
  return task;
};
/** Чужое поручение, закрытое Олегом. */
const doneFor = (assigneeId: string, uuid: string) => {
  const task = create(uuid, T0, assigneeId);
  expectOk(task.complete(OLEG, T0));
  return task;
};

/** Задача списку, Вере и Олегу, и что с ней успели сделать. */
const listed = (
  uuid: string,
  at = T0,
  act: (task: TaskAr) => ReturnType<TaskAr['take']> = () => ok(),
) => {
  const content = { uuid, polisId: POLIS, text: 'Позвонить' };
  const personIds = [VERA, OLEG];
  const task = expectOk(TaskAr.create({ ...content, personIds }, VERA, at));
  expectOk(act(task));
  return task;
};

/** Заявка, которую открыло приложение. */
const ofApp = (
  uuid: string,
  at = T0,
  {
    app = 'open-school',
    kind = 'joinRequest',
    since,
  }: { app?: string; kind?: string; since?: number } = {},
) => {
  const about = { kind, key: uuid, refs: { groupId: 'g1' } };
  const content = { uuid, polisId: POLIS, text: 'Заявка', personIds: [OLEG] };
  const more = { ...content, since };
  return expectOk(TaskAr.createByApp({ ...about, ...more }, app, at));
};
const closed = (uuid: string) => {
  const task = ofApp(uuid);
  expectOk(task.close('expired', T0));
  return task;
};

new RepoContract<TaskAr, StateOf<typeof TaskArDef>, TaskRepo>({
  name: 'TaskJsonRepo',
  real: (path) => new TaskJsonRepo(path),
  fake: () => new TaskRepoFake(),
  sample: (uuid) => create(uuid),
  restore: TaskAr.restore,
  queries: [
    {
      name: 'findOpenByPerson: открытые этого человека, давние первыми',
      rows: [
        create(U1, T0 + 1),
        create(U2),
        create(U3, T0, VERA),
        done(U4),
      ].map((task) => task.snapshot()),
      ask: (repo) => repo.findOpenByPerson(OLEG),
      expect: [U2, U1],
    },
    {
      name: 'findOpenByPerson: ждущие, где он в силе, и взятая им, а не другим',
      rows: [
        listed(U1, T0 + 2),
        listed(U2, T0 + 1, (task) => task.take(OLEG, T0 + 3)),
        listed(U3, T0, (task) => task.take(VERA, T0)),
        listed(U4, T0, (task) => task.decline('Нет', OLEG, T0)),
      ].map((task) => task.snapshot()),
      ask: (repo) => repo.findOpenByPerson(OLEG),
      expect: [U2, U1],
    },
    {
      name: 'findByPolis: все задачи полиса — в целях и закрытые, давние первыми',
      rows: [
        create(U1, T0 + 1, OLEG, { goal: GOAL }),
        done(U2),
        create(U3, T0, OLEG, { polisId: OTHER }),
        create(U4, T0 + 2),
      ].map((task) => task.snapshot()),
      ask: (repo) => repo.findByPolis(POLIS),
      expect: [U2, U1, U4],
    },
    {
      name: 'findByGoals: задачи этих целей, и закрытые, в любом полисе, давние первыми',
      rows: [
        create(U1, T0 + 1, OLEG, { goal: GOAL }),
        create(U2, T0, OLEG, { goal: GOAL, polisId: OTHER }),
        create(U3, T0, OLEG, { goal: { ...GOAL, projectId: OTHER } }),
        create(U4),
      ].map((task) => task.snapshot()),
      ask: (repo) => repo.findByGoals(new Set([GOAL.projectId])),
      expect: [U2, U1],
    },
    {
      name: 'findByPolises: задачи этих полисов, и закрытые, давние первыми',
      rows: [
        create(U1, T0 + 1),
        done(U2),
        create(U3, T0 + 2, OLEG, { polisId: OTHER }),
        create(U4, T0, OLEG, { polisId: testUuid('third') }),
      ].map((task) => task.snapshot()),
      ask: (repo) => repo.findByPolises(new Set([POLIS, OTHER])),
      expect: [U2, U1, U3],
    },
    {
      name: 'findByIds: эти задачи, и закрытые, давние первыми',
      rows: [create(U1, T0 + 1), done(U2), create(U3)].map((task) =>
        task.snapshot(),
      ),
      ask: (repo) => repo.findByIds(new Set([U1, U2, U4])),
      expect: [U2, U1],
    },
    {
      name: 'findOpenByPerson: и задачи приложений, где он назван',
      rows: [ofApp(U1, T0 + 1), create(U2), closed(U3)].map((task) =>
        task.snapshot(),
      ),
      ask: (repo) => repo.findOpenByPerson(OLEG),
      expect: [U2, U1],
    },
    {
      name: 'findOpenByApp: открытые этого вида у этого приложения, давние первыми',
      rows: [
        ofApp(U1, T0 + 1),
        ofApp(U2),
        closed(U3),
        create(U4),
        ofApp(testUuid(5), T0, { app: 'u7-dev' }),
        ofApp(testUuid(6), T0, { kind: 'returnRequest' }),
      ].map((task) => task.snapshot()),
      ask: (repo) => repo.findOpenByApp('open-school', 'joinRequest'),
      expect: [U2, U1],
    },
    {
      name: 'findOpenByApp без вида: все открытые этого приложения',
      rows: [
        ofApp(U1, T0 + 1),
        ofApp(U2, T0, { kind: 'returnRequest' }),
        closed(U3),
        create(U4),
        ofApp(testUuid(5), T0, { app: 'u7-dev' }),
      ].map((task) => task.snapshot()),
      ask: (repo) => repo.findOpenByApp('open-school'),
      expect: [U2, U1],
    },
    {
      name: 'findClosedByAssignee: закрытые, где он исполнитель, во всех полисах, давние первыми',
      rows: [
        done(U1, T0 + 2, { polisId: OTHER }),
        done(U2, T0 + 1, { goal: GOAL }),
        create(U3),
        listed(U4, T0, (task) => {
          expectOk(task.take(OLEG, T0));
          return task.complete(OLEG, T0);
        }),
        listed(testUuid(5), T0, (task) => task.take(VERA, T0)),
        closed(testUuid(6)),
        doneFor(VERA, testUuid(7)),
      ].map((task) => task.snapshot()),
      ask: (repo) => repo.findClosedByAssignee(OLEG),
      expect: [U4, U2, U1],
    },
    {
      name: 'findByAuthor: поставленные им, и закрытые, во всех полисах; задач приложений нет',
      rows: [
        create(U1, T0 + 2, OLEG, { polisId: OTHER }),
        done(U2),
        ofApp(U3),
        by(OLEG, U4),
        listed(testUuid(5), T0 + 1),
      ].map((task) => task.snapshot()),
      ask: (repo) => repo.findByAuthor(VERA),
      expect: [U2, testUuid(5), U1],
    },
    ...(
      [
        ['findByPolis', (repo) => repo.findByPolis(POLIS)],
        ['findOpenByPerson', (repo) => repo.findOpenByPerson(OLEG)],
      ] satisfies [string, (repo: TaskRepo) => Promise<TaskAr[]>][]
    ).map(([name, ask]) => ({
      name: `${name}: место задачи приложения — по дню, с которого ждёт`,
      rows: [
        create(U1, T0 + 1),
        ofApp(U2, T0 + 3, { since: T0 }),
        ofApp(U3, T0 + 2),
      ].map((task) => task.snapshot()),
      ask,
      expect: [U2, U1, U3],
    })),
  ],
}).describe();

const dir = useTempDir('tasks-repo-');

it('закрытая задача возвращается той же; незнакомое поле — отказ, а не потеря', async () => {
  const path = dir().file('projects.task.json');
  const row = JSON.parse(JSON.stringify(done(U1).snapshot()));
  await Bun.write(path, JSON.stringify([row]));
  const repo = new TaskJsonRepo(path);
  expect((await repo.findById(U1))?.snapshot()).toEqual(row);

  await Bun.write(path, JSON.stringify([{ ...row, percent: 90 }]));
  await expect(repo.findById(U1)).rejects.toThrow('percent');
});

it('цель возвращается той же', async () => {
  const repo = new TaskJsonRepo(dir().file('projects.task.json'));
  await repo.save(create(U1, T0, OLEG, { goal: GOAL }));
  expect((await repo.findById(U1))?.goalId).toBe(GOAL.projectId);
});

it('список и кто отказался возвращаются теми же', async () => {
  const path = dir().file('projects.task.json');
  const task = listed(U1, T0, (row) => row.decline('Нет', VERA, T0));
  await new TaskJsonRepo(path).save(task);
  const row = (await new TaskJsonRepo(path).findById(U1))?.snapshot();
  expect(row?.people).toEqual([
    { personId: VERA, declinedAt: T0 },
    { personId: OLEG },
  ]);
  expect(row?.state).toBe('waiting');
});

it('задача приложения возвращается той же, и закрытая', async () => {
  const path = dir().file('projects.task.json');
  const tasks = [ofApp(U1), closed(U2)];
  for (const task of tasks) await new TaskJsonRepo(path).save(task);
  const read = await new TaskJsonRepo(path).findAll();
  expect(read.map((task) => task.snapshot())).toEqual(
    tasks.map((task) => task.snapshot()),
  );
});

it('файла нет — задач нет', async () => {
  const repo = new TaskJsonRepo(dir().file('нет.json'));
  expect(await repo.findById(U1)).toBeUndefined();
  expect(await repo.findOpenByPerson(OLEG)).toEqual([]);
  expect(await repo.findByPolis(POLIS)).toEqual([]);
  expect(await repo.findByGoals(new Set([GOAL.projectId]))).toEqual([]);
  expect(await repo.findOpenByApp('open-school', 'joinRequest')).toEqual([]);
  expect(await repo.findByAuthor(VERA)).toEqual([]);
  expect(await repo.findClosedByAssignee(OLEG)).toEqual([]);
  expect(await repo.findAll()).toEqual([]);
});

it('findAll — и закрытые, и чужие: по ним выкатка сверяет историю', async () => {
  const repo = new TaskJsonRepo(dir().file('projects.task.json'));
  for (const task of [create(U1), done(U2), create(U3, T0, VERA)]) {
    await repo.save(task);
  }
  expect((await repo.findAll()).map(({ uuid }) => uuid)).toEqual([U1, U2, U3]);
});

it('в памяти: сначала пусто, записанное находится', async () => {
  const repo = new TaskMemoryRepo();
  expect(await repo.findOpenByPerson(OLEG)).toEqual([]);
  await repo.save(create(U1));
  expect((await repo.findById(U1))?.uuid).toBe(U1);
});

it('пачка пишется целиком: одна версия разошлась — в файле всё прежнее', async () => {
  const path = dir().file('projects.task.json');
  const repo = new TaskJsonRepo(path);
  await repo.saveAll([create(U1), create(U2)]);
  expect((await repo.findAll()).map(({ uuid }) => uuid)).toEqual([U1, U2]);

  const before = await Bun.file(path).text();
  await expect(repo.saveAll([create(U3), create(U2)])).rejects.toThrow(
    VersionConflict,
  );
  expect(await Bun.file(path).text()).toBe(before);
});

it('пачка и одиночная запись разом — целы обе', async () => {
  const repo = new TaskJsonRepo(dir().file('projects.task.json'));
  await Promise.all([
    ...[repo.saveAll([create(U1), create(U2)]), repo.save(create(U3))],
    repo.saveAll([create(U4)]),
  ]);
  expect(await repo.findAll()).toHaveLength(4);
});
