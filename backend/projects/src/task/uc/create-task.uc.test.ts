import { beforeEach, describe, expect, it } from 'bun:test';
import { type Caller, GuestCaller } from 'dmg-core';
import type { Trace } from 'dmg-core/app';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import {
  ALIEN,
  as,
  fromApp,
  GULNARA,
  LEADER,
  noText,
  OLEG,
  oneLine,
  POLIS,
  PROJECT,
  T1,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { CreateTaskUc } from './create-task.uc';
import { TASK, TaskUcStand } from './task-uc.fixture';

let stand: TaskUcStand;
let uc: CreateTaskUc;
beforeEach(() => {
  stand = new TaskUcStand();
  uc = new CreateTaskUc(stand.deps, stand.module);
});

const VALID = { polisId: POLIS, text: 'Позвонить', assigneeId: OLEG };

const create = (
  by: string | Caller<{ uuid: string }> = VERA,
  input: object = {},
  trace: Trace = TEST_TRACE,
) =>
  uc.handle(
    { ...VALID, ...input },
    typeof by === 'string' ? as(by) : by,
    trace,
  );

describe('CreateTaskUc', () => {
  it('рядовой член ставит задачу члену: она открыта, в истории — одна запись', async () => {
    const said = { taskId: TASK, due: '2026-12-01' };
    expect(expectOk(await create(VERA, said))).toEqual({ taskId: TASK });

    expect(stand.tasks.restoredOrThrow(TASK).details()).toEqual({
      ...{ taskId: TASK, polisId: POLIS, text: 'Позвонить', due: said.due },
      ...{ authorId: VERA, state: 'active', since: T1, closed: undefined },
      assignee: { personId: OLEG, how: 'assigned', at: T1 },
    });
    expect(stand.ctx.published).toMatchObject([
      {
        name: 'projects.task.created',
        payload: { no: 1, at: T1, by: VERA, assigneeId: OLEG },
      },
    ]);
  });

  it('ставит и организатор; id и срок не названы — id даёт сервер, срока нет', async () => {
    const { taskId } = expectOk(await create(LEADER));
    expect(stand.tasks.restoredOrThrow(taskId).details().due).toBeUndefined();
  });

  it('участник, посторонний и гость задачу не ставят', async () => {
    for (const by of [GULNARA, ALIEN]) {
      expectErr(await create(by), 'ACCESS_DENIED');
    }
    expectErr(await create(new GuestCaller()), 'UNAUTHORIZED');
    stand.expectNothingWritten();
  });

  it('исполнитель — член, участник или сам автор', async () => {
    for (const assigneeId of [OLEG, GULNARA, VERA]) {
      const { taskId } = expectOk(await create(VERA, { assigneeId }));
      const task = stand.tasks.restoredOrThrow(taskId);
      expect(task.isAssignedTo(assigneeId)).toBe(true);
    }
  });

  it('исполнитель — посторонний или ушедший участник: TASK_PERSON_NOT_HERE', async () => {
    stand.gone(GULNARA);
    for (const assigneeId of [ALIEN, GULNARA]) {
      const res = await create(VERA, { assigneeId });
      const { payload } = expectErr(res, 'TASK_PERSON_NOT_HERE');
      expect(payload).toEqual({ personId: assigneeId });
    }
    stand.expectNothingWritten();
  });

  it('id занят задачей, и своей прошлой, или чужой историей — TASK_ID_TAKEN', async () => {
    stand.seedTask();
    await stand.recordOf(PROJECT);
    for (const taskId of [TASK, PROJECT]) {
      const { payload } = expectErr(
        await create(VERA, { taskId }),
        'TASK_ID_TAKEN',
      );
      expect(payload).toEqual({ taskId });
    }
    stand.expectNothingWritten();
  });

  it('хозяин полиса — другое приложение: отказ; из хозяина и командой polis — можно', async () => {
    stand.owners = { [POLIS]: 'u7-dev' };
    const res = await create(VERA, {}, fromApp('open-school'));
    const { payload } = expectErr(res, 'POLIS_OWNER_APP_OTHER');
    expect(payload).toEqual({ ownerApp: 'u7-dev' });
    stand.expectNothingWritten();

    expectOk(await create(VERA, {}, fromApp('u7-dev')));
    expectOk(await create(VERA, {}, fromApp('cli')));
  });

  it('закрытый полис задач не берёт — POLIS_CLOSED', async () => {
    stand.closePolis();
    expectErr(await create(), 'POLIS_CLOSED');
    stand.expectNothingWritten();
  });

  it('порядок отказов: право, id, хозяин, закрыт полис, человек', async () => {
    stand.closePolis();
    stand.seedTask();
    const wrong = { taskId: TASK, assigneeId: ALIEN };
    expectErr(await create(ALIEN, wrong), 'ACCESS_DENIED');
    expectErr(await create(VERA, wrong), 'TASK_ID_TAKEN');
    const free = { taskId: testUuid('free'), assigneeId: ALIEN };
    expectErr(await create(VERA, free), 'POLIS_CLOSED');
    stand.members(VERA, OLEG);
    stand.owners = { [POLIS]: 'u7-dev' };
    const other = fromApp('open-school');
    expectErr(await create(VERA, wrong, other), 'TASK_ID_TAKEN');
    expectErr(await create(VERA, free, other), 'POLIS_OWNER_APP_OTHER');
  });

  it('что сделать — одна непустая строка, срок — день', async () => {
    const issues = async (input: object) =>
      expectErr(await create(VERA, input), 'INPUT_VALIDATION').payload.issues;
    expect(await issues({ text: ' ' })).toEqual([noText('text')]);
    expect(await issues({ text: 'Раз\nдва' })).toEqual([oneLine('text')]);
    expect(await issues({ due: 'завтра' })).toMatchObject([{ path: 'due' }]);
    stand.expectNothingWritten();
  });
});
