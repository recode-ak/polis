import { beforeEach, describe, expect, it } from 'bun:test';
import type { Trace } from 'dmg-core/app';
import { expectErr, expectOk, TEST_TRACE } from 'dmg-core/testing';
import {
  as,
  fromApp,
  LEADER,
  MARAT,
  noText,
  OLEG,
  POLIS,
  T1,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { CancelTaskUc } from './cancel-task.uc';
import { TASK, TaskUcStand } from './task-uc.fixture';

let stand: TaskUcStand;
let uc: CancelTaskUc;
beforeEach(() => {
  stand = new TaskUcStand();
  uc = new CancelTaskUc(stand.deps, stand.module);
});

const reason = 'Больше не нужно';

const cancel = (by = VERA, input: object = {}, trace: Trace = TEST_TRACE) =>
  uc.handle({ taskId: TASK, reason, ...input }, as(by), trace);

describe('CancelTaskUc', () => {
  it('автор отменил: закрыта, причина — в задаче и в истории', async () => {
    stand.seedTask();
    expect(expectOk(await cancel())).toEqual({});

    expect(stand.tasks.restoredOrThrow(TASK).details()).toMatchObject({
      state: 'cancelled',
      closed: { by: VERA, at: T1, reason: { text: reason, at: T1 } },
    });
    expect(stand.ctx.published).toMatchObject([
      { name: 'projects.task.cancelled', payload: { no: 2, by: VERA, reason } },
    ]);
  });

  it('автор в полисе — отменяет и любой организатор, а исполнитель нет', async () => {
    stand.seedTask();
    expectErr(await cancel(OLEG), 'ACCESS_DENIED');
    stand.expectNothingWritten();

    for (const by of [LEADER, MARAT]) {
      stand.seedTask();
      expectOk(await cancel(by));
      const { closed } = stand.tasks.restoredOrThrow(TASK).details();
      expect(closed?.by).toBe(by);
    }
  });

  it('исполнитель вышел — автор отменяет', async () => {
    stand.seedTask();
    stand.members(LEADER, VERA);
    expectOk(await cancel());
  });

  it('автор вышел: сам и рядовой член не отменяют, любой организатор — да', async () => {
    stand.seedTask();
    stand.members(LEADER, MARAT, OLEG);
    for (const by of [VERA, OLEG]) {
      expectErr(await cancel(by), 'ACCESS_DENIED');
    }
    stand.expectNothingWritten();
    expectOk(await cancel(MARAT));
  });

  it('без причины — отказ ввода', async () => {
    stand.seedTask();
    const empty = expectErr(
      await cancel(VERA, { reason: ' ' }),
      'INPUT_VALIDATION',
    );
    expect(empty.payload.issues).toEqual([noText('reason')]);
    const none = expectErr(
      await cancel(VERA, { reason: undefined }),
      'INPUT_VALIDATION',
    );
    expect(none.payload.issues).toMatchObject([{ path: 'reason' }]);
    stand.expectNothingWritten();
  });

  it('второй раз — TASK_CLOSED с состоянием, ни версии, ни события', async () => {
    stand.seedTask();
    expectOk(await cancel());
    const before = stand.stored();

    const { payload } = expectErr(await cancel(), 'TASK_CLOSED');

    expect(payload).toEqual({ state: 'cancelled' });
    expect(stand.stored()).toEqual(before);
    expect(stand.ctx.published).toHaveLength(1);
  });

  it('нет задачи; чужое приложение', async () => {
    expectErr(await cancel(), 'TASK_NOT_FOUND');
    stand.seedTask();
    stand.owners = { [POLIS]: 'u7-dev' };
    const other = fromApp('open-school');
    expectErr(await cancel(VERA, {}, other), 'POLIS_OWNER_APP_OTHER');
    stand.expectNothingWritten();
  });

  it('у закрытой право и хозяин отвечают раньше, чем TASK_CLOSED', async () => {
    stand.seedTask({}, (task) => task.complete(OLEG, T1));
    stand.owners = { [POLIS]: 'u7-dev' };
    const other = fromApp('open-school');
    expectErr(await cancel(OLEG, {}, other), 'ACCESS_DENIED');
    expectErr(await cancel(VERA, {}, other), 'POLIS_OWNER_APP_OTHER');
    expectErr(await cancel(VERA, {}, fromApp('cli')), 'TASK_CLOSED');
    stand.expectNothingWritten();
  });
});
