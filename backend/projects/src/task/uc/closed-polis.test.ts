import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE } from 'dmg-core/testing';
import {
  as,
  LEADER,
  OLEG,
  POLIS,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { CancelTaskUc } from './cancel-task.uc';
import { CompleteTaskUc } from './complete-task.uc';
import { CreateTaskUc } from './create-task.uc';
import { DeclineTaskUc } from './decline-task.uc';
import { TASK, TaskUcStand } from './task-uc.fixture';

let stand: TaskUcStand;
beforeEach(() => {
  stand = new TaskUcStand();
  stand.seedTask();
  stand.closePolis();
});

const reason = 'Полис закрыт';

describe('закрытый полис: открытую задачу закрывают, новую не ставят', () => {
  it.each([
    ['done', CompleteTaskUc, OLEG, {}],
    ['declined', DeclineTaskUc, OLEG, { reason }],
    ['cancelled', CancelTaskUc, VERA, { reason }],
  ] as const)('%s — проходит', async (state, Uc, by, said) => {
    const uc = new Uc(stand.deps, stand.module);
    const input = { taskId: TASK, ...said };
    expectOk(await uc.handle(input, as(by), TEST_TRACE));
    expect(stand.stored().state).toBe(state);
  });

  it('постановка — POLIS_CLOSED', async () => {
    const uc = new CreateTaskUc(stand.deps, stand.module);
    const input = { polisId: POLIS, text: 'Ещё', assigneeId: LEADER };
    expectErr(await uc.handle(input, as(LEADER), TEST_TRACE), 'POLIS_CLOSED');
    stand.expectNothingWritten();
  });
});
