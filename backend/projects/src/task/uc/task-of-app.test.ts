import { beforeEach, describe, expect, it } from 'bun:test';
import { GuestCaller } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  ALIEN,
  as,
  fromApp,
  LEADER,
  OLEG,
  POLIS,
  PROJECT,
  T0,
  T1,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { createProjectsModule } from '../../projects.module';
import { AppTaskUcStand, KIND, request, SCHOOL } from './app-task-uc.fixture';
import { TASK } from './task-uc.fixture';

// Задача приложения глазами людей: сделать с ней ничего нельзя, видно — всем.

let stand: AppTaskUcStand;
beforeEach(() => {
  stand = new AppTaskUcStand();
});

const send = (uc: string, input: object, by = LEADER, app = SCHOOL) =>
  createProjectsModule(stand.deps).dispatch(
    { uc, input } as never,
    as(by),
    fromApp(app),
  );
const read = async (uc: string, input: object) =>
  expectOk(
    await createProjectsModule(stand.deps).dispatch(
      { uc, input } as never,
      new GuestCaller(),
      fromApp(),
    ),
  );

const reason = 'Не нужно';
const ACTIONS = [
  ['takeTask', {}],
  ['completeTask', {}],
  ['declineTask', { reason }],
  ['cancelTask', { reason }],
  ['assignTask', { assigneeId: VERA, reason }],
  ['changeTask', { text: 'Другое' }],
  ['moveTask', { goalId: null }],
  ['turnIntoGoal', { result: 'Работает', managerId: VERA }],
] as const;

describe.each(ACTIONS)('%s над задачей приложения', (uc, said) => {
  it('TASK_OF_APP: организатору, названному, постороннему, и у закрытой', async () => {
    const input = { taskId: TASK, ...said };
    stand.seedApp();
    for (const [by, app] of [
      ...[LEADER, VERA, ALIEN].map((by) => [by, SCHOOL] as const),
      [LEADER, 'cli'] as const,
    ]) {
      const { payload } = expectErr(
        await send(uc, input, by, app),
        'TASK_OF_APP',
      );
      expect(payload).toEqual({ app: SCHOOL });
    }
    stand.seedApp({}, (task) => task.close('done', T1));
    expectErr(await send(uc, input), 'TASK_OF_APP');
    stand.expectNothingWritten();
  });
});

describe('задача приложения в ответах', () => {
  const app = {
    ...{ name: SCHOOL, kind: KIND, key: request.key, refs: request.refs },
    since: T0,
  };
  const summary = {
    ...{ taskId: TASK, polis: { polisId: POLIS, name: 'u7-dev' } },
    ...{ text: request.text, state: 'open', since: T0, app },
  };
  const whole = {
    ...summary,
    people: [
      { person: { personId: ALIEN }, left: false },
      { person: { personId: OLEG, name: 'Олег' }, left: false },
    ],
    vacant: false,
  };
  const personIds = [ALIEN, OLEG];

  it('getTask, listTasks, getCurrent: чья, кого зовёт; автора нет, ушедших и ничьих — тоже', async () => {
    stand.seedApp({ personIds });
    expect(await read('getTask', { taskId: TASK })).toEqual(whole);
    const polis = { polisId: POLIS };
    expect(await read('listTasks', polis)).toEqual([whole]);
    const current = await read('getCurrent', polis);
    expect(current).toEqual({ goals: [], tasks: [whole] });
  });

  it('никого из списка в полисе нет — всё равно не vacant', async () => {
    stand.seedApp({ personIds: [ALIEN] });
    const task = await read('getTask', { taskId: TASK });
    expect(task).toMatchObject({ vacant: false, people: [{ left: false }] });
  });

  it('listPersonTasks: рядом с поручением; у поручения app нет', async () => {
    stand.seedApp({ personIds, since: T0 - 5, expiresAt: T1 });
    stand.seedTask({ uuid: testUuid('errand'), at: T0 + 1 });
    const [first, second] = (await read('listPersonTasks', {
      personId: OLEG,
    })) as object[];
    const times = { since: T0 - 5, expiresAt: T1 };
    expect(first).toEqual({ ...summary, app: { ...app, ...times } });
    expect(second).toMatchObject({ author: { personId: VERA } });
    expect(second).not.toHaveProperty('app');
  });

  it('закрытая: исход и день, кто закрыл — не человек', async () => {
    stand.seedApp({ personIds }, (task) => task.close('expired', T1));
    const task = await read('getTask', { taskId: TASK });
    const closed = { at: T1 };
    expect(task).toEqual({ ...whole, state: 'expired', closed });
    expect(await read('listPersonTasks', { personId: OLEG })).toEqual([]);
  });
});

describe('открытая задача приложения держит цель', () => {
  it('отказ называет её приложение и людей; закрыло приложение — цель закрывается', async () => {
    stand.seed();
    const goal = { projectId: PROJECT, name: 'open-polis' };
    const task = stand.seedApp({ goal });
    const stop = { projectId: PROJECT, reason };
    const { payload } = expectErr(
      await send('stopProject', stop),
      'PROJECT_INSIDE_OPEN',
    );
    const of = { name: SCHOOL, kind: KIND, key: request.key };
    const said = { taskId: TASK, text: request.text };
    const row = { ...said, personIds: request.personIds, app: of };
    expect(payload).toEqual({ projects: [], polises: [], tasks: [row] });

    expectOk(task.close('cancelled', T0));
    stand.tasks.seed(task.snapshot());
    expectOk(await send('stopProject', stop));
  });
});
