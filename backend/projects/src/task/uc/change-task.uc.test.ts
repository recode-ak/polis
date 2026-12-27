import { beforeEach, describe, expect, it } from 'bun:test';
import { GuestCaller } from 'dmg-core';
import { expectErr, expectOk } from 'dmg-core/testing';
import {
  ALIEN,
  as,
  fromApp,
  LEADER,
  MARAT,
  noText,
  OLEG,
  oneLine,
  POLIS,
  T0,
  T1,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { ChangeTaskUc } from './change-task.uc';
import { TASK, TaskUcStand } from './task-uc.fixture';

let stand: TaskUcStand;
let uc: ChangeTaskUc;
beforeEach(() => {
  stand = new TaskUcStand();
  uc = new ChangeTaskUc(stand.deps, stand.module);
});

const text = 'Написать в типографию';
const due = '2027-02-01';
const change = (said: object = { text }, by = VERA, app?: string) =>
  uc.handle({ taskId: TASK, ...said }, as(by), fromApp(app));
const details = () => stand.tasks.restoredOrThrow(TASK).details();

describe('ChangeTaskUc', () => {
  it('правит названное; в истории — новое и что было, причины нет', async () => {
    stand.seedTask();
    expect(expectOk(await change({ due }))).toEqual({});
    expectOk(await change({ text, due: null }));
    expect(details()).toMatchObject({ text, state: 'active' });
    expect(details().due).toBeUndefined();
    const old = 'Позвонить в типографию';
    const said = { at: T1, by: VERA };
    expect(stand.ctx.published.map(({ payload }) => payload)).toEqual([
      { ...said, no: 2, due, was: { due: null } },
      { ...said, no: 3, text, due: null, was: { text: old, due } },
    ]);
  });

  it('правят и ждущую: список прежний', async () => {
    stand.seedTask({ personIds: [OLEG] });
    expectOk(await change());
    expect(details()).toMatchObject({
      ...{ text, state: 'waiting', people: [{ personId: OLEG }] },
    });
  });

  it('автор и любой организатор — можно; исполнитель, посторонний и гость — нет', async () => {
    stand.seedTask();
    for (const by of [OLEG, ALIEN]) {
      const { payload } = expectErr(
        await change({ text }, by),
        'ACCESS_DENIED',
      );
      expect(payload).toMatchObject({ rule: 'canChange' });
    }
    const input = { taskId: TASK, text };
    const guest = await uc.handle(input, new GuestCaller(), fromApp());
    expectErr(guest, 'UNAUTHORIZED');
    stand.expectNothingWritten();

    for (const by of [VERA, LEADER, MARAT]) {
      stand.seedTask();
      expectOk(await change({ text }, by));
    }
  });

  it('автор вышел — не правит', async () => {
    stand.seedTask();
    stand.members(LEADER, MARAT, OLEG);
    expectErr(await change(), 'ACCESS_DENIED');
  });

  it('повтор, пусто и снять срок, которого нет, — TASK_NOTHING_CHANGED', async () => {
    stand.seedTask();
    for (const said of [{}, { due: null }]) {
      expectErr(await change(said), 'TASK_NOTHING_CHANGED');
    }
    expectOk(await change());
    const before = stand.stored();
    expectErr(await change(), 'TASK_NOTHING_CHANGED');
    expect(stand.stored()).toEqual(before);
    expect(stand.ctx.published).toHaveLength(1);
  });

  it('текст — одна непустая строка, срок — день', async () => {
    stand.seedTask();
    const issues = async (said: object) =>
      expectErr(await change(said), 'INPUT_VALIDATION').payload.issues;
    expect(await issues({ text: ' ' })).toEqual([noText('text')]);
    expect(await issues({ text: 'Раз\nдва' })).toEqual([oneLine('text')]);
    expect(await issues({ due: 'завтра' })).toMatchObject([{ path: 'due' }]);
    stand.expectNothingWritten();
  });

  it('порядок: ввод, задача, право, хозяин, закрыта, то же', async () => {
    const other = 'open-school';
    expectErr(await change({ text: ' ' }), 'INPUT_VALIDATION');
    expectErr(await change(), 'TASK_NOT_FOUND');
    stand.seedTask({}, (task) => task.complete(OLEG, T0));
    stand.owners = { [POLIS]: 'u7-dev' };
    expectErr(await change({}, OLEG, other), 'ACCESS_DENIED');
    expectErr(await change({}, VERA, other), 'POLIS_OWNER_APP_OTHER');
    const { payload } = expectErr(await change({}, VERA, 'cli'), 'TASK_CLOSED');
    expect(payload).toEqual({ state: 'done' });
    stand.expectNothingWritten();
  });
});
