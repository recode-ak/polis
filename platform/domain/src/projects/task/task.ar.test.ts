import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { TaskAr } from './task.ar';

const ID = testUuid('task');
const POLIS = testUuid('polis');
const [ANNA, VERA] = [testUuid('anna'), testUuid('vera')];
const T0 = Date.UTC(2026, 11, 28);
const T1 = Date.UTC(2027, 0, 11);
const TEXT = 'Позвонить в типографию';
const reason = 'Типография\nзакрыта';

const create = (more: { due?: string } = {}) =>
  expectOk(
    TaskAr.create(
      { uuid: ID, polisId: POLIS, text: TEXT, assigneeId: VERA, ...more },
      ANNA,
      T0,
    ),
  );

/** Задача, которую завели раньше: события заведения уже ушли. */
const stored = () => TaskAr.restore(create().snapshot());

describe('TaskAr.create', () => {
  it('открыта и у исполнителя; автор и срок — как назвали; событие первое', () => {
    const task = create({ due: '2026-12-01' });

    expect(task.snapshot()).toEqual({
      ...{ uuid: ID, createdAt: T0, updatedAt: T0, version: 0 },
      ...{ polisId: POLIS, text: TEXT, due: '2026-12-01', authorId: ANNA },
      assignee: { personId: VERA, how: 'assigned', at: T0 },
      ...{ state: 'active', lastRecord: 1 },
    });
    expect(task.isOpen).toBe(true);
    expect(task.pullEvents()).toEqual([
      {
        name: 'projects.task.created',
        payload: {
          ...{ no: 1, at: T0, by: ANNA },
          ...{ polisId: POLIS, text: TEXT, due: '2026-12-01' },
          assigneeId: VERA,
        },
      },
    ]);
  });

  it('срок не назван — его нет ни в задаче, ни в событии', () => {
    const task = create();
    expect(task.details().due).toBeUndefined();
    expect(JSON.stringify(task.pullEvents())).not.toContain('due');
  });
});

describe('закрытие', () => {
  const ways = [
    ['done', 'completed', (task: TaskAr) => task.complete(VERA, T1), {}, VERA],
    [
      ...(['declined', 'declined'] as const),
      (task: TaskAr) => task.decline(reason, VERA, T1),
      ...([{ reason }, VERA] as const),
    ],
    [
      ...(['cancelled', 'cancelled'] as const),
      (task: TaskAr) => task.cancel(reason, ANNA, T1),
      ...([{ reason }, ANNA] as const),
    ],
  ] as const;

  it.each(ways)(
    '%s: состояние, кто, когда и почему; событие %s со своим номером',
    (state, kind, close, said, by) => {
      const task = stored();
      expectOk(close(task));

      expect(task.isOpen).toBe(false);
      expect(task.snapshot()).toMatchObject({
        ...{ state, updatedAt: T1, lastRecord: 2 },
        assignee: { personId: VERA, how: 'assigned', at: T0 },
      });
      expect(task.snapshot().closed).toStrictEqual({
        record: 2,
        by,
        at: T1,
        ...said,
      });
      const why = 'reason' in said && { reason: { text: reason, at: T1 } };
      expect(task.details().closed).toStrictEqual({ by, at: T1, ...why });
      const events: readonly object[] = task.pullEvents();
      expect(events).toEqual([
        {
          name: `projects.task.${kind}`,
          payload: { no: 2, at: T1, by, ...said },
        },
      ]);
    },
  );

  it.each(ways)(
    '%s закрыта насовсем: любое закрытие — TASK_CLOSED, прежнее цело',
    (state, _, close) => {
      const task = stored();
      expectOk(close(task));
      task.pullEvents();
      const before = task.snapshot();

      for (const [, , again] of ways) {
        const error = expectErr(again(task), 'TASK_CLOSED');
        expect(error.payload).toEqual({ state });
      }
      expect(task.snapshot()).toEqual(before);
      expect(task.pullEvents()).toEqual([]);
    },
  );
});

describe('TaskAr: чья и о ком', () => {
  it('исполнитель — названный, а не автор; люди — автор, исполнитель и кто закрыл', () => {
    const task = stored();
    expect([VERA, ANNA].map((id) => task.isAssignedTo(id))).toEqual([
      true,
      false,
    ]);
    expect(task.polisId).toBe(POLIS);
    expect(task.authorId).toBe(ANNA);
    expect(task.peopleIds()).toEqual([ANNA, VERA]);

    const boss = testUuid('boss');
    expectOk(task.cancel(reason, boss, T1));
    expect(task.peopleIds()).toEqual([ANNA, VERA, boss]);
  });

  it('с какого дня задача — день постановки, а не назначения', () => {
    const row = stored().snapshot();
    const assignee = { ...row.assignee, at: T1 };
    expect(TaskAr.restore({ ...row, assignee }).details().since).toBe(T0);
  });

  it('незнакомое поле в записи — исключение, а не потеря', () => {
    const task = stored();
    expectOk(task.decline(reason, VERA, T1));
    const row = task.snapshot();
    const { assignee, closed } = row;
    for (const bad of [
      { ...row, goalId: POLIS },
      { ...row, assignee: { ...assignee, percent: 90 } },
      { ...row, closed: { ...closed, percent: 90 } },
    ]) {
      expect(() => TaskAr.restore(bad as typeof row)).toThrow();
    }
  });
});
