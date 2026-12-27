import { beforeEach, describe, expect, it } from 'bun:test';
import { UserCaller } from 'dmg-core';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';

// Задачи — приложение целиком, данные на диске. Каждый шаг — новое
// приложение, как новый процесс.

const dir = useTempDir('app-tasks-');
const T0 = Date.UTC(2027, 0, 11);
const [LEADER, VERA] = [testUuid('nurbolat'), testUuid('vera')];
const TASK = testUuid('task');
const leader = { personId: LEADER, name: 'Нурболат' };
const vera = { personId: VERA, name: 'Вера' };
const people = [leader, vera].map(({ personId, name }, at) =>
  person({ uuid: personId, name, telegramId: 1001 + at }),
);

const send = (path: string, input: object, by = LEADER) => {
  const [module = '', uc = ''] = path.split('.');
  return new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => T0 },
  ).dispatchByName(
    module,
    { uc, input },
    new UserCaller({ uuid: by }),
    testTrace(),
  );
};
const act = async <T = object>(path: string, input: object, by = LEADER) =>
  expectOk(await send(path, input, by)) as T;
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
const stored = () => Bun.file(dir().file('projects.task.json')).json();
const history = async () =>
  plain(await act('history.getHistory', { objectId: TASK }));

let polisId: string;
beforeEach(async () => {
  const basis = 'так решили';
  const made = { name: 'u7-dev', leaderId: LEADER, basis };
  ({ polisId } = await act('polis.registerPolis', made));
  const member = { polisId, personId: VERA, voice: false, basis };
  await act('polis.acceptMember', member);
});

const create = () => {
  const content = { polisId, text: 'Позвонить', due: '2027-01-15' };
  const input = { taskId: TASK, ...content, assigneeId: VERA };
  return act('projects.createTask', input);
};

describe('App: задачи', () => {
  it('поставили и выполнили — на диске, в ответах и в истории по id задачи', async () => {
    const mine = () => act('projects.listPersonTasks', { personId: VERA });
    // Файла задач ещё нет: каталог прежней версии открывается.
    expect(await Bun.file(dir().file('projects.task.json')).exists()).toBe(
      false,
    );
    expect(await mine()).toEqual([]);

    expect(await create()).toEqual({ taskId: TASK });
    expect(await mine()).toMatchObject([{ taskId: TASK, state: 'active' }]);
    await act('projects.completeTask', { taskId: TASK }, VERA);

    expect(await stored()).toMatchObject([
      {
        ...{ uuid: TASK, polisId, state: 'done', authorId: LEADER },
        ...{ due: '2027-01-15', closed: { record: 2, by: VERA, at: T0 } },
      },
    ]);
    expect(await mine()).toEqual([]);
    expect(plain(await act('projects.getTask', { taskId: TASK }))).toEqual({
      ...{ taskId: TASK, polis: { polisId, name: 'u7-dev' } },
      ...{ text: 'Позвонить', due: '2027-01-15', author: leader },
      assignee: { person: vera, how: 'assigned', at: T0, left: false },
      ...{ vacant: false, state: 'done', since: T0 },
      closed: { by: vera, at: T0 },
    });
    expect(await history()).toEqual({
      object: 'task',
      records: [
        {
          ...{ kind: 'created', no: 1, at: T0, by: leader, polisId },
          ...{ text: 'Позвонить', due: '2027-01-15', assignee: vera },
        },
        { kind: 'completed', no: 2, at: T0, by: vera },
      ],
    });
  });

  it('два «выполнена» разом — одно прошло, другому TASK_CLOSED, событие одно', async () => {
    await create();
    const complete = (by: string) =>
      send('projects.completeTask', { taskId: TASK }, by);

    const results = await Promise.all([complete(VERA), complete(LEADER)]);

    const denied = results.filter((res) => !res.ok);
    expect(denied).toHaveLength(1);
    for (const res of denied) {
      expect(expectErr(res, 'TASK_CLOSED').payload).toEqual({ state: 'done' });
    }
    expect((await history()).records).toHaveLength(2);
  });

  it('цель и задача разом: закрыть и поставить, закрыть и переместить — проходит одно', async () => {
    const makeGoal = async (name: string) =>
      (
        await act<{ projectId: string }>('projects.createProject', {
          ...{ polisId, name, result: 'Работает', managerId: VERA },
        })
      ).projectId;
    const stop = (projectId: string) =>
      send('projects.stopProject', { projectId, reason: 'Передумали' });
    const put = (goalId: string) => {
      const said = { polisId, text: 'Вёрстка', assigneeId: VERA };
      return send('projects.createTask', { ...said, goalId });
    };
    const move = (goalId: string) =>
      send('projects.moveTask', { taskId: TASK, goalId });
    await create();

    // Команды идут по одной, а кто первый — не обещано: пробуем оба порядка.
    const tries = [
      ['Раз', (goal: string) => [stop(goal), put(goal)]],
      ['Два', (goal: string) => [put(goal), stop(goal)]],
      ['Три', (goal: string) => [stop(goal), move(goal)]],
      ['Четыре', (goal: string) => [move(goal), stop(goal)]],
    ] as const;
    for (const [name, both] of tries) {
      const goalId = await makeGoal(name);
      const results = await Promise.all(both(goalId));

      const denied = results.flatMap((res) => (res.ok ? [] : [res.error.code]));
      expect([name, denied]).toEqual([name, [expect.any(String)]]);
      const { state } = await act<{ state: string }>('projects.getProject', {
        projectId: goalId,
      });
      const inside = await act<{ state: string }[]>('projects.listTasks', {
        ...{ polisId, goalId },
      });
      // Либо цель закрыта и пуста, либо открыта и с задачей.
      const seen = [denied[0], state, inside.length];
      expect([
        ['PROJECT_CLOSED', 'stopped', 0],
        ['PROJECT_INSIDE_OPEN', 'open', 1],
      ]).toContainEqual(seen as [string, string, number]);
    }
  });
});
