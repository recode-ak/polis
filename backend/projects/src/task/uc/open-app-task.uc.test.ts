import { beforeEach, describe, expect, it } from 'bun:test';
import { type Caller, GuestCaller, type Identified } from 'dmg-core';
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
  TEAM,
  VERA,
} from '../../project/uc/project-uc.fixture';
import {
  ALONE,
  AppTaskUcStand,
  BEHIND,
  DEV,
  FREE,
  KIND,
  NOWHERE,
  request,
  SCHOOL,
} from './app-task-uc.fixture';
import { OpenAppTaskUc } from './open-app-task.uc';
import { OTHER_POLIS, TASK } from './task-uc.fixture';

let stand: AppTaskUcStand;
let uc: OpenAppTaskUc;
beforeEach(() => {
  stand = new AppTaskUcStand();
  uc = new OpenAppTaskUc(stand.deps, stand.module);
});

const open = (
  more: object = {},
  app: string | undefined = SCHOOL,
  caller: Caller<Identified> = ALONE,
) => uc.handle({ kind: KIND, ...request, ...more }, caller, fromApp(app));
const stored = (uuid: string) => stand.tasks.restoredOrThrow(uuid).snapshot();

describe('OpenAppTaskUc: открыть', () => {
  it.each([
    ['само', ALONE],
    ['по действию человека', BEHIND],
  ])('хозяин полиса, %s: задача и запись — от приложения', async (_, by) => {
    stand.seed();
    const more = {
      ...{ goalId: PROJECT, due: '2027-02-01' },
      ...{ since: T0, expiresAt: T1 + 1 },
    };
    const { taskId, openedFor } = expectOk(await open(more, SCHOOL, by));

    expect(openedFor).toEqual([VERA, OLEG]);
    expect(stored(taskId)).toMatchObject({
      ...{ polisId: POLIS, goalId: PROJECT, text: request.text },
      ...{ state: 'open', due: '2027-02-01', createdAt: T1 },
      app: {
        ...{ name: SCHOOL, kind: KIND, key: request.key, refs: request.refs },
        ...{ since: T0, expiresAt: T1 + 1 },
      },
    });
    expect(stand.past).toMatchObject([
      {
        ...{ name: 'projects.task.appOpened', aggregateId: taskId },
        payload: {
          ...{ app: SCHOOL, personIds: [VERA, OLEG] },
          goal: { projectId: PROJECT, name: 'open-polis' },
        },
      },
    ]);
    expect(stand.past[0]?.payload).not.toHaveProperty('by');
  });

  it('людей полиса не сверяет: назвать можно и постороннего', async () => {
    const { openedFor } = expectOk(await open({ personIds: [ALIEN] }));
    expect(openedFor).toEqual([ALIEN]);
  });

  it('чужое приложение, безымянное, команда polis; полис без хозяина — отказ', async () => {
    for (const [app, polisId] of [
      ...([DEV, 'cli', ''] as const).map((app) => [app, POLIS] as const),
      [SCHOOL, TEAM] as const,
      ...[SCHOOL, 'cli', ''].map((app) => [app, FREE] as const),
    ]) {
      const trace = fromApp(app === '' ? undefined : app);
      const input = { kind: KIND, ...request, polisId };
      const res = await uc.handle(input, ALONE, trace);
      const { payload } = expectErr(res, 'ACCESS_DENIED');
      expect(payload.rule).toBe('ownerAlone');
    }
    stand.expectNothingWritten();
  });

  it('человек, и руководитель, и гость — отказ на входе', async () => {
    for (const by of [as(LEADER), new GuestCaller<Identified>()]) {
      expectErr(await open({}, SCHOOL, by), 'UNAUTHORIZED');
    }
    stand.expectNothingWritten();
  });

  it('людей не назвали, вид или ключ пуст, исход во входе — INPUT_VALIDATION', async () => {
    const wrong = [
      ...[{ personIds: [] }, { kind: ' ' }, { key: '' }],
      { quiet: 'да' },
    ];
    for (const more of [...wrong, { refs: { id: 1 } }, { outcome: 'done' }]) {
      expectErr(await open(more), 'INPUT_VALIDATION');
    }
    stand.expectNothingWritten();
  });
});

describe('OpenAppTaskUc: место', () => {
  const far = testUuid('far-goal');
  const shut = testUuid('shut-goal');
  const own = testUuid('own-project');
  beforeEach(() => {
    stand.seedOther({ uuid: far, polisId: OTHER_POLIS });
    stand.seedOther({ uuid: own, ownPolisId: TEAM });
    stand.seedOther({ uuid: shut }, (goal) => goal.stop('Так', LEADER, T0));
  });

  it.each([
    ['полиса нет', { polisId: NOWHERE }, 'POLIS_NOT_FOUND'],
    ['цели нет', { goalId: testUuid('none') }, 'PROJECT_NOT_FOUND'],
    ['это проект', { goalId: own }, 'PROJECT_HAS_OWN_POLIS'],
    ['цель другого полиса', { goalId: far }, 'TASK_GOAL_ELSEWHERE'],
    ['цель закрыта', { goalId: shut }, 'PROJECT_CLOSED'],
  ] as const)('%s — %#', async (_, more, code) => {
    expectErr(await open(more), code);
    stand.expectNothingWritten();
  });

  it('полис закрыт — отказ и новой, и повтору; чужому — «не хозяин»', async () => {
    stand.seedApp();
    stand.shut.add(POLIS);
    expectErr(await open({ key: 'other' }), 'POLIS_CLOSED');
    expectErr(await open({ text: 'Другое' }), 'POLIS_CLOSED');
    expectErr(await open({ goalId: far }), 'POLIS_CLOSED');
    expectErr(await open({}, DEV), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });
});

describe('OpenAppTaskUc: повтор', () => {
  it('то же самое — та же задача, никому не впервые, ничего не записано', async () => {
    stand.seedApp();
    const res = expectOk(await open({ since: T1 }));
    expect(res).toEqual({ taskId: TASK, openedFor: [] });
    stand.expectNothingWritten();
  });

  it('новое — приводит; впервые — кого в списке не было', async () => {
    stand.seed();
    stand.seedApp({ goal: { projectId: PROJECT, name: 'open-polis' } });
    const more = { personIds: [LEADER, VERA], polisId: OTHER_POLIS };
    const res = expectOk(await open(more));
    expect(res).toEqual({ taskId: TASK, openedFor: [LEADER] });
    expect(stored(TASK)).toMatchObject({ polisId: OTHER_POLIS, version: 1 });
    expect(stand.past).toMatchObject([
      {
        name: 'projects.task.appChanged',
        payload: {
          ...{ polisId: OTHER_POLIS, goal: null, personIds: [LEADER, VERA] },
          was: {
            ...{ polisId: POLIS, personIds: [VERA, OLEG] },
            goal: { projectId: PROJECT, name: 'open-polis' },
          },
        },
      },
    ]);
  });

  it('ключ закрыли и открыли снова — новая задача, прежняя закрыта', async () => {
    stand.seedApp({}, (task) => task.close('done', T0));
    const { taskId, openedFor } = expectOk(await open());
    expect(taskId).not.toBe(TASK);
    expect(openedFor).toEqual([VERA, OLEG]);
    expect(stored(TASK).state).toBe('done');
  });

  it('вид и ключ те же, а приложение другое — задачи разные', async () => {
    stand.seedApp({ app: DEV, polisId: TEAM });
    const { taskId } = expectOk(await open());
    expect(taskId).not.toBe(TASK);
    expect(stored(TASK).version).toBe(0);
  });

  it('у ключа другой вид — задачи разные', async () => {
    stand.seedApp({ kind: 'returnRequest' });
    expect(expectOk(await open()).taskId).not.toBe(TASK);
  });
});
