import { beforeEach, describe, expect, it } from 'bun:test';
import type { TaskAr } from '@polis/domain/projects';
import { SystemCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import {
  LEADER,
  OLEG,
  POLIS,
  PROJECT,
  T0,
  T1,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { AppTaskUcStand } from './app-task-uc.fixture';
import { ListDoneTasksUc } from './list-done-tasks.uc';
import { OTHER_POLIS } from './task-uc.fixture';

const SITE = { projectId: PROJECT, name: 'Сайт прежде' };
const [SAID, LOOSE, MOVED] = [
  testUuid('said'),
  testUuid('loose'),
  testUuid('moved'),
];
const system = new SystemCaller<{ uuid: string }>({
  ...{ module: 'reports', kind: 'useCase', name: 'listReports' },
});

let stand: AppTaskUcStand;
beforeEach(() => {
  stand = new AppTaskUcStand();
  stand.seed();
});

const PERIOD = { from: T0, to: T1 };
const ask = (input: object) =>
  new ListDoneTasksUc(stand.deps, stand.module).handle(
    { ...PERIOD, ...input } as never,
    system,
    TEST_TRACE,
  );
const list = async (input: object) => expectOk(await ask(input));
const ids = async (input: object) =>
  (await list(input)).map(({ taskId }) => taskId).toSorted();
const done =
  (at: number, words?: string, by = OLEG) =>
  (task: TaskAr) =>
    task.complete(by, at, undefined, words);

describe('ListDoneTasksUc', () => {
  it('выполненная: полис, цель под нынешним именем, исполнитель, кто закрыл и слова', async () => {
    stand.seedTask(
      { uuid: SAID, goal: SITE },
      done(T0 + 1, 'Позвонил', LEADER),
    );
    expect(await list({ polisId: POLIS })).toEqual([
      {
        ...{ taskId: SAID, text: 'Позвонить в типографию', polisId: POLIS },
        goal: { projectId: PROJECT, name: 'open-polis' },
        assigneeId: OLEG,
        closed: {
          ...{ at: T0 + 1, by: LEADER },
          words: { text: 'Позвонил', at: T0 + 1 },
        },
      },
    ]);
  });

  it('исполнителя не было, слов нет или стёрты — полей тоже нет', async () => {
    stand.seedTask(
      { uuid: SAID, personIds: [VERA, OLEG] },
      done(T0, 'Позвонил', LEADER),
      (task) => task.eraseWords(T0 + 5),
    );
    stand.seedTask({ uuid: LOOSE }, done(T0));
    const text = 'Позвонить в типографию';
    const [erased, silent] = (await list({ polisId: POLIS })).toSorted((a) =>
      a.taskId === SAID ? -1 : 1,
    );
    expect(erased).toStrictEqual({
      ...{ taskId: SAID, text, polisId: POLIS },
      closed: { at: T0, by: LEADER, wordsErasedAt: T0 + 5 },
    });
    expect(silent).toStrictEqual({
      ...{ taskId: LOOSE, text, polisId: POLIS, assigneeId: OLEG },
      closed: { at: T0, by: OLEG },
    });
  });

  it('открытых, отменённых, ставших целью и задач приложения нет', async () => {
    stand.seedTask({ uuid: testUuid('active') });
    stand.seedTask({ uuid: testUuid('declined') }, (task) =>
      task.decline('Некогда', OLEG, T0),
    );
    stand.seedTask({ uuid: testUuid('cancelled') }, (task) =>
      task.cancel('Лишнее', VERA, T0),
    );
    stand.seedTask({ uuid: testUuid('became') }, (task) =>
      task.become(testUuid('new-goal'), VERA, T0),
    );
    stand.seedApp({ uuid: testUuid('app') }, (task) => task.close('done', T0));
    expect(await list({ polisId: POLIS })).toEqual([]);
  });

  it('промежуток: from входит, to — нет', async () => {
    for (const at of [T0 - 1, T0, T1 - 1, T1]) {
      const uuid = testUuid(`at-${at}`);
      stand.seedTask({ uuid, at: T0 - 10 }, done(at));
    }
    expect(await ids({ polisId: POLIS })).toEqual(
      [testUuid(`at-${T0}`), testUuid(`at-${T1 - 1}`)].toSorted(),
    );
  });

  it('цель передана: у полиса — закрытые в нём, у цели — все', async () => {
    stand.seedTask({ uuid: SAID, goal: SITE }, done(T0));
    stand.seedTask({ uuid: LOOSE }, done(T0));
    stand.seedTask({ uuid: MOVED, polisId: OTHER_POLIS, goal: SITE }, done(T0));
    expect(await ids({ polisId: POLIS })).toEqual([SAID, LOOSE].toSorted());
    expect(await ids({ polisId: OTHER_POLIS })).toEqual([MOVED]);
    const both = await list({ goalId: PROJECT });
    expect(both.map(({ taskId, polisId }) => [taskId, polisId])).toEqual(
      expect.arrayContaining([
        [SAID, POLIS],
        [MOVED, OTHER_POLIS],
      ]),
    );
    expect(both).toHaveLength(2);
  });

  it('по человеку: где он исполнитель, во всех полисах; закрыл за другого — нет', async () => {
    stand.seedTask({ uuid: SAID, goal: SITE }, done(T0, 'Позвонил', LEADER));
    stand.seedTask({ uuid: MOVED, polisId: OTHER_POLIS }, done(T1 - 1));
    stand.seedTask({ uuid: LOOSE, assigneeId: VERA }, done(T0));
    stand.seedTask({ uuid: testUuid('late') }, done(T1));
    stand.seedTask({ uuid: testUuid('active') });
    stand.seedTask({ uuid: testUuid('declined') }, (task) =>
      task.decline('Некогда', OLEG, T0),
    );
    stand.seedTask({ uuid: testUuid('cancelled') }, (task) =>
      task.cancel('Лишнее', VERA, T0),
    );
    stand.seedApp({ uuid: testUuid('app') }, (task) => task.close('done', T0));
    const mine = await list({ personId: OLEG });
    expect(new Map(mine.map((task) => [task.taskId, task]))).toMatchObject(
      new Map([
        [SAID, { polisId: POLIS, assigneeId: OLEG, closed: { by: LEADER } }],
        [MOVED, { polisId: OTHER_POLIS, assigneeId: OLEG }],
      ]),
    );
    expect(mine).toHaveLength(2);
    expect(await ids({ personId: VERA })).toEqual([LOOSE]);
  });

  it('по нескольким полисам: закрытые в каждом; незнакомый — без отказа, и полис не спрошен', async () => {
    stand.seedTask({ uuid: SAID, goal: SITE }, done(T0));
    stand.seedTask({ uuid: MOVED, polisId: OTHER_POLIS }, done(T1 - 1));
    stand.seedTask({ uuid: LOOSE, polisId: testUuid('third') }, done(T0));
    stand.seedTask({ uuid: testUuid('late') }, done(T1));
    const polisIds = [POLIS, OTHER_POLIS, testUuid('nowhere')];
    expect(await ids({ polisIds })).toEqual([SAID, MOVED].toSorted());
    expect(await ids({ polisIds: [] })).toEqual([]);
    expect(stand.polis.received).toEqual([]);
  });

  it('по целям — где бы ни закрыли; вместе с полисами — каждое один раз', async () => {
    stand.seedTask({ uuid: SAID, goal: SITE }, done(T0));
    stand.seedTask({ uuid: MOVED, polisId: OTHER_POLIS, goal: SITE }, done(T0));
    stand.seedTask({ uuid: LOOSE }, done(T0));
    stand.seedTask({ uuid: testUuid('late'), goal: SITE }, done(T1));
    const goalIds = [PROJECT, testUuid('no')];
    expect(await ids({ goalIds })).toEqual([SAID, MOVED].toSorted());
    expect(await ids({ polisIds: [POLIS], goalIds })).toEqual(
      [SAID, MOVED, LOOSE].toSorted(),
    );
    expect(await ids({ goalIds: [] })).toEqual([]);
  });

  it('по id — когда бы ни закрыли; открытых и незнакомых нет', async () => {
    stand.seedTask({ uuid: SAID, goal: SITE }, done(T0));
    stand.seedTask({ uuid: MOVED, polisId: OTHER_POLIS }, done(T1 + 9));
    stand.seedTask({ uuid: LOOSE }, done(T0));
    stand.seedTask({ uuid: testUuid('active') });
    const taskIds = [SAID, MOVED, testUuid('active'), testUuid('no')];
    const any = { from: undefined, to: undefined, taskIds };
    expect(await ids(any)).toEqual([SAID, MOVED].toSorted());
    expect(await ids({ taskIds })).toEqual([SAID]);
  });

  it('незнакомый человек — пусто, без отказа; полис не спрошен', async () => {
    expect(await list({ personId: testUuid('no one') })).toEqual([]);
    expect(stand.polis.received).toEqual([]);
  });

  it('незнакомые полис и цель — отказ, а не пусто', async () => {
    const polisId = testUuid('nowhere');
    expectErr(await ask({ polisId }), 'POLIS_NOT_FOUND');
    const goalId = testUuid('no-goal');
    const { payload } = expectErr(await ask({ goalId }), 'PROJECT_NOT_FOUND');
    expect(payload).toEqual({ projectId: goalId });
  });

  it.each([
    ['ничьи', {}],
    ['и полис, и цель', { polisId: POLIS, goalId: PROJECT }],
    ['и полис, и человек', { polisId: POLIS, personId: OLEG }],
    ['и цель, и человек', { goalId: PROJECT, personId: OLEG }],
    ['все трое', { polisId: POLIS, goalId: PROJECT, personId: OLEG }],
    ['и полис, и полисы', { polisId: POLIS, polisIds: [POLIS] }],
    ['и полис, и цели', { polisId: POLIS, goalIds: [PROJECT] }],
    ['и цель, и цели', { goalId: PROJECT, goalIds: [PROJECT] }],
    ['и полис, и id', { polisId: POLIS, taskIds: [SAID] }],
    ['без начала', { polisId: POLIS, from: undefined }],
    ['без конца', { polisId: POLIS, to: undefined }],
  ])('%s — вход не годится', async (_, input) => {
    expectErr(await ask(input), 'INPUT_VALIDATION');
  });
});
