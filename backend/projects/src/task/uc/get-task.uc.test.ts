import { beforeEach, describe, expect, it } from 'bun:test';
import { type Caller, GuestCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE } from 'dmg-core/testing';
import {
  as,
  GULNARA,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  PROJECT,
  T0,
  T1,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { GetTaskUc } from './get-task.uc';
import { TASK, TaskUcStand } from './task-uc.fixture';

let stand: TaskUcStand;
let uc: GetTaskUc;
beforeEach(() => {
  stand = new TaskUcStand();
  uc = new GetTaskUc(stand.deps, stand.module);
});

const get = async (caller: Caller<{ uuid: string }> = new GuestCaller()) =>
  uc.handle({ taskId: TASK }, caller, TEST_TRACE);

const vera = { personId: VERA, name: 'Вера' };
const oleg = { personId: OLEG, name: 'Олег' };

describe('GetTaskUc', () => {
  it('открытая: видна и гостю — где, кто поставил, кто делает и с какого дня', async () => {
    stand.seedTask({ due: '2026-12-01' });
    const said = {
      ...{ taskId: TASK, polis: { polisId: POLIS, name: 'u7-dev' } },
      ...{ text: 'Позвонить в типографию', due: '2026-12-01', author: vera },
      assignee: { person: oleg, how: 'assigned', at: T0, left: false },
      ...{ vacant: false, state: 'active', since: T0 },
    };
    expect(expectOk(await get())).toEqual(said);
    expect(expectOk(await get(as(LEADER)))).toEqual(said);
  });

  it('участник — здесь; исполнитель ушёл — left, а открытая ещё и vacant', async () => {
    stand.seedTask({ assigneeId: GULNARA });
    expect(expectOk(await get())).toMatchObject({
      ...{ assignee: { left: false }, vacant: false },
    });

    stand.gone(GULNARA);
    expect(expectOk(await get())).toMatchObject({
      assignee: { person: { personId: GULNARA }, left: true },
      ...{ vacant: true, state: 'active' },
    });
  });

  it('в цели: какая — с нынешним именем; в «Текущих» поля нет', async () => {
    stand.seed();
    stand.seedTask({ goal: { projectId: PROJECT, name: 'Прежнее имя' } });
    const goal = { projectId: PROJECT, name: 'open-polis' };
    expect(expectOk(await get()).goal).toEqual(goal);

    stand.seedTask();
    expect(expectOk(await get()).goal).toBeUndefined();
  });

  it('закрытая: кто, когда и почему; исполнитель остался, места нет', async () => {
    const reason = 'Не нужно';
    stand.seedTask({}, (task) => task.cancel(reason, MARAT, T1));
    stand.members(LEADER, MARAT);
    expect(expectOk(await get())).toMatchObject({
      ...{ state: 'cancelled', vacant: false },
      assignee: { person: oleg, left: true },
      closed: {
        ...{ at: T1, by: { personId: MARAT } },
        reason: { text: reason, at: T1 },
      },
    });
  });

  it('выполненная — без причины', async () => {
    stand.seedTask({}, (task) => task.complete(OLEG, T1));
    expect(expectOk(await get()).closed).toEqual({ at: T1, by: oleg });
  });

  it('сервис людей молчит — ответ без имён', async () => {
    stand.seedTask();
    stand.silence();
    expect(expectOk(await get())).toMatchObject({
      author: { personId: VERA },
      assignee: { person: { personId: OLEG } },
    });
  });

  it('задачи нет — TASK_NOT_FOUND', async () => {
    const { payload } = expectErr(await get(), 'TASK_NOT_FOUND');
    expect(payload).toEqual({ taskId: TASK });
  });
});
