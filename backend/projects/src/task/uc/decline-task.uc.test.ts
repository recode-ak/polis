import { beforeEach, describe, expect, it } from 'bun:test';
import type { TaskAr } from '@polis/domain/projects';
import type { Trace } from 'dmg-core/app';
import { expectErr, expectOk, TEST_TRACE } from 'dmg-core/testing';
import {
  as,
  fromApp,
  GULNARA,
  LEADER,
  noText,
  OLEG,
  POLIS,
  T1,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { DeclineTaskUc } from './decline-task.uc';
import { TASK, TaskUcStand } from './task-uc.fixture';

let stand: TaskUcStand;
let uc: DeclineTaskUc;
beforeEach(() => {
  stand = new TaskUcStand();
  uc = new DeclineTaskUc(stand.deps, stand.module);
});

const reason = 'Не успею:\nуезжаю';

const decline = (by = OLEG, input: object = {}, trace: Trace = TEST_TRACE) =>
  uc.handle({ taskId: TASK, reason, ...input }, as(by), trace);

describe('DeclineTaskUc', () => {
  it('исполнитель отказался: закрыта, причина — в задаче и в истории', async () => {
    stand.seedTask();
    expect(expectOk(await decline())).toEqual({});

    expect(stand.tasks.restoredOrThrow(TASK).details()).toMatchObject({
      state: 'declined',
      closed: { by: OLEG, at: T1, reason: { text: reason, at: T1 } },
    });
    expect(stand.ctx.published).toMatchObject([
      { name: 'projects.task.declined', payload: { no: 2, by: OLEG, reason } },
    ]);
  });

  it('участник отказывается, пока он здесь; ушёл — ACCESS_DENIED', async () => {
    stand.seedTask({ assigneeId: GULNARA });
    stand.gone(GULNARA);
    expectErr(await decline(GULNARA), 'ACCESS_DENIED');
    stand.participants({ [POLIS]: [GULNARA] });
    expectOk(await decline(GULNARA));
  });

  it('за исполнителя не отказываются ни автор, ни организатор', async () => {
    stand.seedTask();
    for (const by of [VERA, LEADER]) {
      expectErr(await decline(by), 'ACCESS_DENIED');
    }
    stand.expectNothingWritten();
  });

  it('без причины — отказ ввода', async () => {
    stand.seedTask();
    const empty = expectErr(
      await decline(OLEG, { reason: ' ' }),
      'INPUT_VALIDATION',
    );
    expect(empty.payload.issues).toEqual([noText('reason')]);
    const none = expectErr(
      await decline(OLEG, { reason: undefined }),
      'INPUT_VALIDATION',
    );
    expect(none.payload.issues).toMatchObject([{ path: 'reason' }]);
    stand.expectNothingWritten();
  });

  it('второй раз — TASK_CLOSED с состоянием, ни версии, ни события', async () => {
    stand.seedTask();
    expectOk(await decline());
    const before = stand.stored();

    const { payload } = expectErr(await decline(), 'TASK_CLOSED');

    expect(payload).toEqual({ state: 'declined' });
    expect(stand.stored()).toEqual(before);
    expect(stand.ctx.published).toHaveLength(1);
  });

  it('из списка: ждёт остальных; последний закрыл', async () => {
    stand.seedTask({ personIds: [OLEG, GULNARA] });
    expectOk(await decline());
    expect(stand.stored().state).toBe('waiting');
    expectErr(await decline(), 'TASK_ALREADY_DECLINED');
    expectOk(await decline(GULNARA));
    expect(stand.stored().state).toBe('declined');
    expect(stand.ctx.published).toMatchObject([
      { payload: { no: 2, by: OLEG, reason, waits: true } },
      { payload: { no: 3, by: GULNARA, reason } },
    ]);
    expect(stand.ctx.published[1]?.payload).not.toHaveProperty('waits');
  });

  it('взял другой — TASK_TAKEN; ни автор, ни организатор из списка не выйдут', async () => {
    const personIds = [OLEG, GULNARA];
    stand.seedTask({ personIds }, (task) => task.take(GULNARA, T1));
    const { payload } = expectErr(await decline(), 'TASK_TAKEN');
    expect(payload).toEqual({ assigneeId: GULNARA });
    for (const by of [VERA, LEADER]) {
      expectErr(await decline(by), 'ACCESS_DENIED');
    }
    stand.expectNothingWritten();
  });

  it('порядок: закрыта, уже отказался, взял другой', async () => {
    const personIds = [OLEG, GULNARA];
    const past = [
      (task: TaskAr) => task.decline(reason, OLEG, T1),
      (task: TaskAr) => task.take(GULNARA, T1),
    ];
    stand.seedTask({ personIds }, ...past);
    stand.owners = { [POLIS]: 'u7-dev' };
    const other = fromApp('open-school');
    expectErr(await decline(OLEG, {}, other), 'POLIS_OWNER_APP_OTHER');
    const own = fromApp('u7-dev');
    expectErr(await decline(OLEG, {}, own), 'TASK_ALREADY_DECLINED');
    stand.seedTask({ personIds }, ...past, (t) => t.complete(GULNARA, T1));
    expectErr(await decline(OLEG, {}, own), 'TASK_CLOSED');
    stand.expectNothingWritten();
  });

  it('нет задачи; чужое приложение', async () => {
    expectErr(await decline(), 'TASK_NOT_FOUND');
    stand.seedTask();
    stand.owners = { [POLIS]: 'u7-dev' };
    const other = fromApp('open-school');
    expectErr(await decline(OLEG, {}, other), 'POLIS_OWNER_APP_OTHER');
    stand.expectNothingWritten();
  });

  it('у закрытой право и хозяин отвечают раньше, чем TASK_CLOSED', async () => {
    stand.seedTask({}, (task) => task.complete(OLEG, T1));
    stand.owners = { [POLIS]: 'u7-dev' };
    const other = fromApp('open-school');
    expectErr(await decline(VERA, {}, other), 'ACCESS_DENIED');
    expectErr(await decline(OLEG, {}, other), 'POLIS_OWNER_APP_OTHER');
    expectErr(await decline(OLEG, {}, fromApp('cli')), 'TASK_CLOSED');
    stand.expectNothingWritten();
  });
});
