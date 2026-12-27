import { beforeEach, describe, expect, it } from 'bun:test';
import type { TaskAr } from '@polis/domain/projects';
import { GuestCaller } from 'dmg-core';
import { expectErr, expectOk } from 'dmg-core/testing';
import {
  ALIEN,
  as,
  fromApp,
  GULNARA,
  LEADER,
  OLEG,
  POLIS,
  T0,
  T1,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { DeclineTaskUc } from './decline-task.uc';
import { TakeTaskUc } from './take-task.uc';
import { TASK, TaskUcStand } from './task-uc.fixture';

let stand: TaskUcStand;
let uc: TakeTaskUc;
beforeEach(() => {
  stand = new TaskUcStand();
  uc = new TakeTaskUc(stand.deps, stand.module);
});

const PAIR = { personIds: [OLEG, GULNARA] };
const reason = 'Не успею';
const take = (by = OLEG, app?: string) =>
  uc.handle({ taskId: TASK }, as(by), fromApp(app));
const details = () => stand.tasks.restoredOrThrow(TASK).details();

const refuse = (by: string) => (task: TaskAr) => task.decline(reason, by, T0);
const taken = (by: string) => (task: TaskAr) => task.take(by, T0);

describe('TakeTaskUc', () => {
  it('взял — исполнитель он, с этого мига; в истории — одна запись', async () => {
    stand.seedTask(PAIR);
    expect(expectOk(await take())).toEqual({});
    expect(details()).toMatchObject({
      ...{ state: 'active', since: T0 },
      assignee: { personId: OLEG, how: 'taken', at: T1 },
    });
    expect(stand.ctx.published).toEqual([
      expect.objectContaining({
        name: 'projects.task.taken',
        payload: { no: 2, at: T1, by: OLEG },
      }),
    ]);
  });

  it('берёт и участник, и автор, и организатор — если назван', async () => {
    for (const by of [GULNARA, VERA, LEADER]) {
      stand.seedTask({ personIds: [OLEG, by] });
      expectOk(await take(by));
    }
  });

  it('не назван — ACCESS_DENIED: и автор, и организатор, и гость', async () => {
    stand.seedTask(PAIR);
    for (const by of [VERA, LEADER, ALIEN]) {
      const { payload } = expectErr(await take(by), 'ACCESS_DENIED');
      expect(payload).toMatchObject({ rule: 'canTake' });
    }
    const guest = await uc.handle(
      { taskId: TASK },
      new GuestCaller(),
      fromApp(),
    );
    expectErr(guest, 'UNAUTHORIZED');
    stand.expectNothingWritten();
  });

  it('ушёл — не берёт; вернулся — берёт', async () => {
    stand.seedTask(PAIR);
    stand.gone(GULNARA);
    expectErr(await take(GULNARA), 'ACCESS_DENIED');
    stand.participants({ [POLIS]: [GULNARA] });
    expectOk(await take(GULNARA));
  });

  it('повтор — TASK_TAKEN с ним же, событие одно; второму — с id первого', async () => {
    stand.seedTask(PAIR);
    expectOk(await take());
    const before = stand.stored();
    for (const by of [OLEG, GULNARA]) {
      const { payload } = expectErr(await take(by), 'TASK_TAKEN');
      expect(payload).toEqual({ assigneeId: OLEG });
    }
    expect(stand.stored()).toEqual(before);
    expect(stand.ctx.published).toHaveLength(1);
  });

  it('запоздалый повтор после своего отказа задачу не возвращает', async () => {
    stand.seedTask(PAIR);
    expectOk(await take());
    const decline = new DeclineTaskUc(stand.deps, stand.module);
    const said = { taskId: TASK, reason };
    expectOk(await decline.handle(said, as(OLEG), fromApp()));
    expectErr(await take(), 'TASK_ALREADY_DECLINED');
    expect(stand.stored().state).toBe('waiting');
    expectOk(await take(GULNARA));
  });

  it('порядок: ввод, задача, право, хозяин, закрыта, отказался, взята', async () => {
    const input = { taskId: 'x' };
    expectErr(await uc.handle(input, as(OLEG), fromApp()), 'INPUT_VALIDATION');
    expectErr(await take(), 'TASK_NOT_FOUND');

    const other = 'open-school';
    stand.owners = { [POLIS]: 'u7-dev' };
    // Олег отказался, Гульнара взяла и выполнила: нарушено всё сразу.
    const past = [refuse(OLEG), taken(GULNARA)];
    stand.seedTask(PAIR, ...past, (task) => task.complete(GULNARA, T0));
    expectErr(await take(VERA, other), 'ACCESS_DENIED');
    expectErr(await take(OLEG, other), 'POLIS_OWNER_APP_OTHER');
    const { payload } = expectErr(await take(OLEG, 'cli'), 'TASK_CLOSED');
    expect(payload).toEqual({ state: 'done' });
    stand.seedTask(PAIR, ...past);
    expectErr(await take(OLEG, 'cli'), 'TASK_ALREADY_DECLINED');
    stand.seedTask(PAIR, taken(GULNARA));
    expectErr(await take(OLEG, 'cli'), 'TASK_TAKEN');
    stand.expectNothingWritten();
  });
});
