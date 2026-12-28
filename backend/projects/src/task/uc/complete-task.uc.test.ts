import { beforeEach, describe, expect, it } from 'bun:test';
import type { Trace } from 'dmg-core/app';
import { expectErr, expectOk, TEST_TRACE } from 'dmg-core/testing';
import {
  ALIEN,
  as,
  fromApp,
  GULNARA,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  T1,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { CompleteTaskUc } from './complete-task.uc';
import { TASK, TaskUcStand } from './task-uc.fixture';

let stand: TaskUcStand;
let uc: CompleteTaskUc;
beforeEach(() => {
  stand = new TaskUcStand();
  uc = new CompleteTaskUc(stand.deps, stand.module);
});

const complete = (by = OLEG, trace: Trace = TEST_TRACE) =>
  uc.handle({ taskId: TASK }, as(by), trace);
const completeWith = (words: string, by = OLEG) =>
  uc.handle({ taskId: TASK, words }, as(by), TEST_TRACE);

describe('CompleteTaskUc', () => {
  it('исполнитель выполнил: закрыта, в истории — кто и когда', async () => {
    stand.seedTask();
    expect(expectOk(await complete())).toEqual({});

    expect(stand.tasks.restoredOrThrow(TASK).details()).toMatchObject({
      ...{ state: 'done', closed: { by: OLEG, at: T1 } },
    });
    expect(stand.ctx.published).toMatchObject([
      { name: 'projects.task.completed', payload: { no: 2, at: T1, by: OLEG } },
    ]);
  });

  it('исполнитель — участник: тоже выполняет', async () => {
    stand.seedTask({ assigneeId: GULNARA });
    expectOk(await complete(GULNARA));
  });

  it('организатор отметил выполненной: закрыл он, исполнитель прежний', async () => {
    stand.seedTask();
    expectOk(await complete(MARAT));

    expect(stand.tasks.restoredOrThrow(TASK).details()).toMatchObject({
      ...{ state: 'done', closed: { by: MARAT, at: T1 } },
      assignee: { personId: OLEG },
    });
    expect(stand.ctx.published).toMatchObject([
      { name: 'projects.task.completed', payload: { no: 2, by: MARAT } },
    ]);
  });

  it('чужими руками — ACCESS_DENIED: ни автор, ни посторонний', async () => {
    stand.seedTask();
    for (const by of [VERA, ALIEN]) {
      expectErr(await complete(by), 'ACCESS_DENIED');
    }
    stand.expectNothingWritten();
  });

  it('ждущую отмечает организатор, не беря: исполнителя нет; из списка — нельзя', async () => {
    stand.seedTask({ personIds: [OLEG, GULNARA] });
    for (const by of [OLEG, GULNARA, VERA]) {
      expectErr(await complete(by), 'ACCESS_DENIED');
    }
    stand.expectNothingWritten();
    expectOk(await complete(MARAT));
    const { state, assignee, closed } = stand.tasks
      .restoredOrThrow(TASK)
      .details();
    expect({ state, assignee, closed }).toEqual({
      ...{ state: 'done', assignee: undefined },
      closed: { by: MARAT, at: T1 },
    });
  });

  it('взявший из списка выполняет', async () => {
    const personIds = [OLEG, GULNARA];
    stand.seedTask({ personIds }, (task) => task.take(GULNARA, T1));
    expectErr(await complete(OLEG), 'ACCESS_DENIED');
    expectOk(await complete(GULNARA));
  });

  it('исполнитель ушёл, член он был или участник, — ACCESS_DENIED; организатору можно', async () => {
    stand.seedTask();
    stand.members(LEADER, VERA);
    expectErr(await complete(), 'ACCESS_DENIED');

    stand.seedTask({ assigneeId: GULNARA });
    stand.gone(GULNARA);
    expectErr(await complete(GULNARA), 'ACCESS_DENIED');
    stand.expectNothingWritten();
    expectOk(await complete(LEADER));
  });

  it('второй раз — TASK_CLOSED с состоянием, ни версии, ни события', async () => {
    stand.seedTask();
    expectOk(await complete());
    const before = stand.stored();

    const { payload } = expectErr(await complete(), 'TASK_CLOSED');

    expect(payload).toEqual({ state: 'done' });
    expect(stand.stored()).toEqual(before);
    expect(stand.ctx.published).toHaveLength(1);
  });

  it('порядок отказов: нет задачи, право, хозяин, закрыта', async () => {
    const { payload } = expectErr(await complete(), 'TASK_NOT_FOUND');
    expect(payload).toEqual({ taskId: TASK });

    stand.seedTask({}, (task) => task.complete(OLEG, T1));
    stand.owners = { [POLIS]: 'u7-dev' };
    const other = fromApp('open-school');
    expectErr(await complete(VERA, other), 'ACCESS_DENIED');
    expectErr(await complete(OLEG, other), 'POLIS_OWNER_APP_OTHER');
    expectErr(await complete(OLEG, fromApp('cli')), 'TASK_CLOSED');
    stand.expectNothingWritten();
  });

  it('со словами: они у закрытой, край обрезан; в событиях их нет', async () => {
    stand.seedTask();
    stand.owners = { [POLIS]: 'cli' };
    const res = await uc.handle(
      { taskId: TASK, words: '  Позвонил\r\nПриняли ' },
      as(OLEG),
      fromApp('cli'),
    );
    expect(expectOk(res)).toEqual({});

    const text = 'Позвонил\nПриняли';
    expect(stand.tasks.restoredOrThrow(TASK).details().closed).toEqual({
      ...{ by: OLEG, at: T1, words: { text, at: T1 } },
    });
    const names = stand.ctx.published.map(({ name }) => name);
    expect(names).toEqual(['projects.task.completed', 'projects.task.settled']);
    expect(JSON.stringify(stand.ctx.published)).not.toContain('Позвонил');
  });

  it('за исполнителя и ждущую закрыл организатор: слова его, исполнитель прежний', async () => {
    const said = { by: MARAT, at: T1, words: { text: 'Звонил сам', at: T1 } };
    for (const [seed, assignee] of [
      [{}, { personId: OLEG }],
      [{ personIds: [OLEG, GULNARA] }, undefined],
    ] as const) {
      stand.seedTask(seed);
      expectOk(await completeWith('Звонил сам', MARAT));
      const task = stand.tasks.restoredOrThrow(TASK).details();
      expect(task.closed).toEqual(said);
      expect(task.assignee?.personId).toBe(assignee?.personId);
    }
  });

  it('слова пустые или длиннее 4000 — INPUT_VALIDATION, задача открыта; 4000 — можно', async () => {
    stand.seedTask();
    for (const words of ['', ' \n ', 'а'.repeat(4001)]) {
      const { payload } = expectErr(
        await completeWith(words),
        'INPUT_VALIDATION',
      );
      expect(payload.issues).toMatchObject([{ path: 'words' }]);
    }
    stand.expectNothingWritten();
    expectOk(await completeWith('а'.repeat(4000)));
  });
});
