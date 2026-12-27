import { beforeEach, describe, expect, it } from 'bun:test';
import { type Caller, GuestCaller } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  as,
  fromApp,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  PROJECT,
  T0,
  T1,
  TEAM,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { MoveTaskUc } from './move-task.uc';
import { OTHER_POLIS, TASK, TaskUcStand } from './task-uc.fixture';

const SITE = { projectId: PROJECT, name: 'open-polis' };
const SHOP = { projectId: testUuid('shop'), name: 'Касса' };

let stand: TaskUcStand;
let uc: MoveTaskUc;
beforeEach(() => {
  stand = new TaskUcStand();
  uc = new MoveTaskUc(stand.deps, stand.module);
  stand.seed();
  stand.seedOther({ uuid: SHOP.projectId, name: SHOP.name });
});

const move = (
  goalId: string | null = PROJECT,
  by: string | Caller<{ uuid: string }> = VERA,
  app?: string,
) =>
  uc.handle(
    { taskId: TASK, goalId },
    typeof by === 'string' ? as(by) : by,
    fromApp(app),
  );
const goalId = () => stand.tasks.restoredOrThrow(TASK).goalId;

describe('MoveTaskUc', () => {
  it('в цель, в другую, в «Текущие»: в истории — откуда и куда, с именами', async () => {
    stand.seedTask();
    const ways = [
      [SITE, null],
      [SHOP, SITE],
      [null, SHOP],
    ] as const;
    for (const [goal] of ways) {
      const res = await move(goal ? goal.projectId : null);
      expect(expectOk(res)).toEqual({});
      expect(goalId()).toBe(goal?.projectId);
    }
    expect(stand.ctx.published).toMatchObject(
      ways.map(([goal, was], at) => ({
        name: 'projects.task.moved',
        payload: { no: at + 2, at: T1, by: VERA, goal, was: { goal: was } },
      })),
    );
    expect(stand.repo.saved).toEqual([]);
  });

  it('автор и любой организатор — можно; исполнитель и гость — нет', async () => {
    stand.seedTask({ authorId: OLEG, assigneeId: VERA });
    // Вера ещё и руководит целью: прав на задачу это не даёт.
    const { payload } = expectErr(await move(), 'ACCESS_DENIED');
    expect(payload).toMatchObject({ rule: 'canMove' });
    expectErr(await move(PROJECT, new GuestCaller()), 'UNAUTHORIZED');
    stand.expectNothingWritten();

    for (const by of [OLEG, LEADER, MARAT]) {
      stand.seedTask({ authorId: OLEG, assigneeId: VERA });
      expectOk(await move(PROJECT, by));
    }
  });

  it('автор вышел — не перемещает', async () => {
    stand.seedTask();
    stand.members(LEADER, MARAT, OLEG);
    expectErr(await move(), 'ACCESS_DENIED');
    expectOk(await move(PROJECT, MARAT));
  });

  it('цели нет, это проект, чужая, закрыта — свой отказ', async () => {
    stand.seedTask();
    const [far, team, shut] = [testUuid('far'), testUuid('t'), testUuid('s')];
    stand.seedOther({ uuid: far, polisId: OTHER_POLIS });
    stand.seedOther({ uuid: team, ownPolisId: TEAM });
    stand.seedOther({ uuid: shut }, (p) => p.complete(LEADER, T0, 'да'));
    const none = testUuid('nothing');
    const wrong = [
      [none, 'PROJECT_NOT_FOUND', { projectId: none }],
      [team, 'PROJECT_HAS_OWN_POLIS', { ownPolisId: TEAM }],
      [far, 'TASK_GOAL_ELSEWHERE', { polisId: OTHER_POLIS }],
      [shut, 'PROJECT_CLOSED', { state: 'completed' }],
    ] as const;
    for (const [goal, code, payload] of wrong) {
      const res = expectErr(await move(goal), code);
      expect(res.payload as object).toEqual(payload);
    }
    stand.expectNothingWritten();
  });

  it('повтор, и «Текущие» в «Текущие», — TASK_NOTHING_CHANGED, событие одно', async () => {
    stand.seedTask();
    expectErr(await move(null), 'TASK_NOTHING_CHANGED');
    expectOk(await move());
    const before = stand.stored();
    expectErr(await move(), 'TASK_NOTHING_CHANGED');
    expect(stand.stored()).toEqual(before);
    expect(stand.ctx.published).toHaveLength(1);
  });

  it('закрыты и задача, и цель — TASK_CLOSED', async () => {
    stand.seedTask({ goal: SITE }, (task) => task.complete(OLEG, T0));
    stand.given((p) => p.stop('так', LEADER, T0));
    for (const goal of [PROJECT, SHOP.projectId, null]) {
      const { payload } = expectErr(await move(goal), 'TASK_CLOSED');
      expect(payload).toEqual({ state: 'done' });
    }
    stand.expectNothingWritten();
  });

  it('порядок: ввод, задача, право, цель есть, хозяин, цель, закрыта', async () => {
    const other = 'open-school';
    const input = { taskId: 'x', goalId: PROJECT };
    const bad = await uc.handle(input, as(VERA), fromApp());
    expectErr(bad, 'INPUT_VALIDATION');
    const none = testUuid('nothing');
    expectErr(await move(none, OLEG), 'TASK_NOT_FOUND');

    stand.seedTask({}, (task) => task.complete(OLEG, T0));
    stand.owners = { [POLIS]: 'u7-dev' };
    expectErr(await move(none, OLEG, other), 'ACCESS_DENIED');
    expectErr(await move(none, VERA, other), 'PROJECT_NOT_FOUND');
    expectErr(await move(PROJECT, VERA, other), 'POLIS_OWNER_APP_OTHER');
    expectErr(await move(PROJECT, VERA, 'cli'), 'TASK_CLOSED');

    stand.seedTask();
    stand.given((p) => p.stop('так', LEADER, T0));
    expectErr(await move(PROJECT, VERA, other), 'POLIS_OWNER_APP_OTHER');
    expectErr(await move(PROJECT, VERA, 'cli'), 'PROJECT_CLOSED');
    stand.expectNothingWritten();
  });

  it('два нарушения сразу: хозяин, проект, чужая, закрыта', async () => {
    stand.seedTask();
    const [far, shut] = [testUuid('far'), testUuid('s')];
    const closed = { uuid: far, polisId: OTHER_POLIS, ownPolisId: TEAM };
    stand.seedOther(closed, (p) => p.stop('так', LEADER, T0));
    const elsewhere = { uuid: shut, polisId: OTHER_POLIS };
    stand.seedOther(elsewhere, (p) => p.stop('так', LEADER, T0));
    expectErr(await move(far), 'PROJECT_HAS_OWN_POLIS');
    expectErr(await move(shut), 'TASK_GOAL_ELSEWHERE');

    stand.owners = { [POLIS]: 'u7-dev' };
    const res = await move(far, VERA, 'open-school');
    expectErr(res, 'POLIS_OWNER_APP_OTHER');
    stand.expectNothingWritten();
  });

  it('цель не названа вовсе — отказ ввода: «Текущие» — это null', async () => {
    stand.seedTask();
    const input = { taskId: TASK } as never;
    const res = await uc.handle(input, as(VERA), fromApp());
    const { issues } = expectErr(res, 'INPUT_VALIDATION').payload;
    expect(issues).toMatchObject([{ path: 'goalId' }]);
  });
});
