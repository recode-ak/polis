import { expect, it } from 'bun:test';
import { TaskAr, type TaskArDef } from '@polis/domain/projects';
import type { StateOf } from 'dmg-core';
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

const done = (uuid: string) => {
  const task = create(uuid);
  expectOk(task.complete(OLEG, T0));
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
      name: 'findOpenByAssignee: открытые этого человека, давние первыми',
      rows: [
        create(U1, T0 + 1),
        create(U2),
        create(U3, T0, VERA),
        done(U4),
      ].map((task) => task.snapshot()),
      ask: (repo) => repo.findOpenByAssignee(OLEG),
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

it('файла нет — задач нет', async () => {
  const repo = new TaskJsonRepo(dir().file('нет.json'));
  expect(await repo.findById(U1)).toBeUndefined();
  expect(await repo.findOpenByAssignee(OLEG)).toEqual([]);
  expect(await repo.findByPolis(POLIS)).toEqual([]);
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
  expect(await repo.findOpenByAssignee(OLEG)).toEqual([]);
  await repo.save(create(U1));
  expect((await repo.findById(U1))?.uuid).toBe(U1);
});
