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

  it('ждёт: список, кто здесь, а кто отказался; исполнителя нет', async () => {
    const personIds = [OLEG, GULNARA];
    stand.seedTask({ personIds }, (task) => task.decline('Нет', OLEG, T1));
    const gulnara = { personId: GULNARA, name: 'Гульнара' };
    const task = expectOk(await get());
    expect(task.assignee).toBeUndefined();
    expect(task).toMatchObject({ state: 'waiting', vacant: false });
    expect(task.people).toEqual([
      { person: oleg, left: false, declinedAt: T1 },
      { person: gulnara, left: false },
    ]);
  });

  it('закрытая со списком — left ни у кого, хоть в полисе никого из них нет', async () => {
    const personIds = [OLEG, GULNARA];
    stand.seedTask({ personIds }, (task) => task.complete(MARAT, T1));
    stand.members(LEADER, MARAT);
    stand.gone(GULNARA);
    expect(expectOk(await get()).people).toMatchObject([
      ...[{ left: false }, { left: false }],
    ]);
  });

  it('назначенная без списка — people нет', async () => {
    stand.seedTask();
    expect(JSON.stringify(expectOk(await get()))).not.toContain('people');
  });

  it('в силе только ушедший — ждёт и vacant: отказавшийся не в счёт', async () => {
    const personIds = [OLEG, GULNARA];
    stand.seedTask({ personIds }, (task) => task.decline('Нет', OLEG, T1));
    stand.gone(GULNARA);
    expect(expectOk(await get())).toMatchObject({
      ...{ state: 'waiting', vacant: true },
      people: [{ left: false }, { left: true }],
    });
  });

  it('один из списка здесь — не vacant', async () => {
    stand.seedTask({ personIds: [OLEG, GULNARA] });
    stand.gone(GULNARA);
    expect(expectOk(await get()).vacant).toBe(false);
  });

  it('взявший ушёл — vacant, хоть в списке кто-то и есть', async () => {
    const personIds = [OLEG, GULNARA];
    stand.seedTask({ personIds }, (task) => task.take(GULNARA, T1));
    expect(expectOk(await get())).toMatchObject({
      ...{ state: 'active', vacant: false, since: T0 },
      assignee: { how: 'taken', at: T1 },
    });
    stand.gone(GULNARA);
    expect(expectOk(await get())).toMatchObject({
      ...{ state: 'active', vacant: true, assignee: { left: true } },
    });
  });

  it('выполнили не беря — ни исполнителя, ни места; список остался', async () => {
    stand.seedTask({ personIds: [OLEG] }, (task) => task.complete(MARAT, T1));
    const task = expectOk(await get());
    expect(task.assignee).toBeUndefined();
    expect(task).toMatchObject({ state: 'done', vacant: false });
    expect(task.people).toEqual([{ person: oleg, left: false }]);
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
      // Ушёл, но `left` — только об открытой: у закрытой людей не ищут.
      assignee: { person: oleg, left: false },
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

  it('слова закрывшего: нынешние и прежние, видны и гостю; стёр — только когда', async () => {
    const [at, now] = [T0 + 1, T0 + 2];
    const task = stand.seedTask(
      {},
      (row) => row.complete(OLEG, T0, undefined, 'Дозвонился'),
      (row) => row.sayWords('Макет приняли', at),
    );
    const words = {
      ...{ text: 'Макет приняли', at },
      previous: [{ text: 'Дозвонился', at: T0 }],
    };
    const said = { at: T0, by: oleg };
    for (const caller of [new GuestCaller(), as(OLEG)]) {
      const { closed } = expectOk(await get(caller));
      expect(closed).toEqual({ ...said, words });
    }

    expectOk(task.eraseWords(now));
    stand.tasks.seed(task.snapshot());
    const { closed } = expectOk(await get());
    expect(closed).toEqual({ ...said, wordsErasedAt: now });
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
