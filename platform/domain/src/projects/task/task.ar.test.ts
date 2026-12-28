import { describe, expect, it } from 'bun:test';
import type { DomainError, Result } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { TaskAr, type TaskGoal } from './task.ar';

const ID = testUuid('task');
const POLIS = testUuid('polis');
const [ANNA, VERA] = [testUuid('anna'), testUuid('vera')];
const [OLEG, GULNARA] = [testUuid('oleg'), testUuid('gulnara')];
const T0 = Date.UTC(2026, 11, 28);
const T1 = Date.UTC(2027, 0, 11);
const T2 = Date.UTC(2027, 0, 12);
const TEXT = 'Позвонить в типографию';
const reason = 'Типография\nзакрыта';

const [SITE, SHOP] = ['Сайт', 'Касса'].map((name) => ({
  projectId: testUuid(name),
  name,
})) as [TaskGoal, TaskGoal];

const create = (more: { due?: string; goal?: TaskGoal } = {}) =>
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

describe('TaskAr: цель', () => {
  const move = (task: TaskAr, goal: TaskGoal | null, was: TaskGoal | null) =>
    task.move({ goal, was }, ANNA, T1);

  it('поставлена в цель: в задаче — её id, в событии — и имя на тот день', () => {
    const task = create({ goal: SITE });
    expect(task.goalId).toBe(SITE.projectId);
    expect(task.details().goalId).toBe(SITE.projectId);
    expect(task.snapshot()).not.toHaveProperty('goal');
    expect(task.pullEvents()).toMatchObject([{ payload: { goal: SITE } }]);
  });

  it('цели не назвали — её нет ни в задаче, ни в событии', () => {
    const task = create();
    expect(task.goalId).toBeUndefined();
    expect(task.snapshot()).not.toHaveProperty('goalId');
    const [created] = task.pullEvents();
    expect(created?.payload).not.toHaveProperty('goal');
  });

  it('цель → другая → «Текущие» → первая: каждый раз видно, откуда', () => {
    const task = TaskAr.restore(create({ goal: SITE }).snapshot());
    const ways = [
      [SHOP, SITE],
      [null, SHOP],
      [SITE, null],
    ] as const;
    for (const [goal, was] of ways) {
      expectOk(move(task, goal, was));
      expect(task.goalId).toBe(goal?.projectId);
    }
    const said = { at: T1, by: ANNA };
    expect(task.pullEvents() as readonly object[]).toEqual(
      ways.map(([goal, was], at) => ({
        name: 'projects.task.moved',
        payload: { no: at + 2, ...said, goal, was: { goal: was } },
      })),
    );
    expect(task.snapshot()).toMatchObject({
      ...{ uuid: ID, polisId: POLIS, text: TEXT, authorId: ANNA },
      ...{ state: 'active', lastRecord: 4, updatedAt: T1 },
      assignee: { personId: VERA, at: T0 },
    });
  });

  it('из «Текущих» в «Текущие» поля цели не остаётся', () => {
    const task = TaskAr.restore(create({ goal: SITE }).snapshot());
    expectOk(move(task, null, SITE));
    expect(JSON.stringify(task.snapshot())).not.toContain('goalId');
  });

  it('она уже там, и в «Текущих», — TASK_NOTHING_CHANGED, версия прежняя', () => {
    for (const goal of [SITE, null]) {
      const row = create(goal ? { goal } : {}).snapshot();
      const task = TaskAr.restore(row);
      const before = task.snapshot();
      expectErr(move(task, goal, goal), 'TASK_NOTHING_CHANGED');
      expect(task.snapshot()).toEqual(before);
      expect(task.pullEvents()).toEqual([]);
    }
  });

  it('закрытую не переместить, и туда, где она лежит', () => {
    const task = TaskAr.restore(create({ goal: SITE }).snapshot());
    expectOk(task.cancel(reason, ANNA, T1));
    for (const goal of [SHOP, SITE, null]) {
      const { payload } = expectErr(move(task, goal, SITE), 'TASK_CLOSED');
      expect(payload).toEqual({ state: 'cancelled' });
    }
    expect(task.goalId).toBe(SITE.projectId);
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

describe('TaskAr.become: стала целью', () => {
  const GOAL = testUuid('grown');
  const grow = (task: TaskAr) => task.become(GOAL, ANNA, T2);

  it('из ждущей, назначенной и взятой: кто, как и список — на месте', () => {
    const assignee = { personId: VERA, at: T0 };
    for (const [task, kept] of [
      [after(PAIR), { people: [{ personId: VERA }, { personId: OLEG }] }],
      [stored(), { assignee: { ...assignee, how: 'assigned' } }],
      [
        after(PAIR, refuse(OLEG), take(VERA)),
        {
          assignee: { ...assignee, how: 'taken', at: T1 },
          people: [{ personId: VERA }, declined(OLEG)],
        },
      ],
    ] as const) {
      const { state: _, ...before } = seen(task);
      const { lastRecord } = task.snapshot();
      expectOk(grow(task));
      const { state, ...left } = seen(task);
      expect([state, task.isOpen]).toEqual(['became', false]);
      expect(left).toEqual(before);
      expect(left).toMatchObject(kept);
      const no = lastRecord + 1;
      const closed = { by: ANNA, at: T2, projectId: GOAL };
      expect(task.snapshot().closed).toStrictEqual({ record: no, ...closed });
      expect(task.details().closed).toStrictEqual(closed);
      expect(task.pullEvents() as readonly object[]).toStrictEqual([
        {
          name: 'projects.task.became',
          payload: { no, at: T2, by: ANNA, projectId: GOAL },
        },
      ]);
    }
  });

  it('её id цели и отказ называют; у открытой и иначе закрытой его нет', () => {
    const task = stored();
    expect(task.becameId).toBeUndefined();
    expectOk(grow(task));
    expect(task.becameId).toBe(GOAL);
    const ending = { state: 'became' as const, projectId: GOAL };
    expect(task.ending()).toStrictEqual(ending);
    for (const act of [
      ...[grow, take(VERA), refuse(VERA), assign({ assigneeId: OLEG })],
      (one: TaskAr) => one.complete(VERA, T2),
      (one: TaskAr) => one.cancel(reason, ANNA, T2),
      (one: TaskAr) => one.move({ goal: SITE, was: null }, ANNA, T2),
      (one: TaskAr) => one.changeDetails({ text: 'Иначе' }, ANNA, T2),
    ]) {
      const again = TaskAr.restore(task.snapshot());
      expect(refused(again, act, 'TASK_CLOSED').payload).toEqual(ending);
    }
    expect(task.doerIds).toEqual([]);
  });

  it('выполненную, отклонённую, отменённую целью не сделать', () => {
    for (const [state, close] of [
      ['done', (task: TaskAr) => task.complete(VERA, T1)],
      ['declined', refuse(VERA)],
      ['cancelled', (task: TaskAr) => task.cancel(reason, ANNA, T1)],
    ] as const) {
      const task = after({ assigneeId: VERA }, close);
      const { payload } = refused(task, grow, 'TASK_CLOSED');
      expect(payload).toStrictEqual({ state });
      expect(task.becameId).toBeUndefined();
    }
  });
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
    const assignee = { personId: VERA, how: 'taken', at: T1 } as const;
    expect(TaskAr.restore({ ...row, assignee }).details().since).toBe(T0);
  });

  it('незнакомое поле в записи — исключение, а не потеря', () => {
    const task = stored();
    expectOk(task.decline(reason, VERA, T1));
    const row = task.snapshot();
    const { assignee, closed } = row;
    for (const bad of [
      { ...row, percent: 90 },
      { ...row, assignee: { ...assignee, percent: 90 } },
      { ...row, closed: { ...closed, percent: 90 } },
    ]) {
      expect(() => TaskAr.restore(bad as typeof row)).toThrow();
    }
  });
});

type Act = (task: TaskAr) => Result<unknown, DomainError>;
const take =
  (by: string, at = T1): Act =>
  (task) =>
    task.take(by, at);
const refuse =
  (by: string, at = T1): Act =>
  (task) =>
    task.decline(reason, by, at);
type Named = { assigneeId?: string; personIds?: readonly string[] };
const assign =
  (named: Named, at = T1): Act =>
  (task) =>
    task.assign({ ...named, reason }, ANNA, at);

/** Задача Анны после названных шагов; их события уже ушли. */
const after = (named: Named, ...acts: readonly Act[]) => {
  const input = { uuid: ID, polisId: POLIS, text: TEXT, ...named };
  const task = expectOk(TaskAr.create(input, ANNA, T0));
  for (const act of acts) expectOk(act(task));
  return TaskAr.restore(task.snapshot());
};
const PAIR = { personIds: [VERA, OLEG] };
const seen = (task: TaskAr) => {
  const { state, assignee, people } = task.snapshot();
  return { state, assignee, people };
};
const declined = (personId: string, declinedAt = T1) => ({
  personId,
  declinedAt,
});

/** Отказ не тронул ни состояния, ни версии, ни событий. */
const refused = (task: TaskAr, act: Act, code: string) => {
  const before = task.snapshot();
  const error: DomainError = expectErr(act(task), code);
  expect(task.snapshot()).toEqual(before);
  expect(task.pullEvents()).toEqual([]);
  return error;
};

describe('TaskAr: поставлена списку', () => {
  it('ждёт, исполнителя нет; повторы схлопнуты и в событии', () => {
    const personIds = [VERA, OLEG, VERA];
    const input = { uuid: ID, polisId: POLIS, text: TEXT, personIds };
    const task = expectOk(TaskAr.create(input, ANNA, T0));

    expect(task.snapshot()).toEqual({
      ...{ uuid: ID, createdAt: T0, updatedAt: T0, version: 0 },
      ...{ polisId: POLIS, text: TEXT, authorId: ANNA },
      people: [{ personId: VERA }, { personId: OLEG }],
      ...{ state: 'waiting', lastRecord: 1 },
    });
    expect(task.isOpen).toBe(true);
    const [created] = task.pullEvents();
    expect(created?.payload).toEqual({
      ...{ no: 1, at: T0, by: ANNA, polisId: POLIS, text: TEXT },
      personIds: [VERA, OLEG],
    });
  });

  it('один в списке — не назначен: ждёт, пока возьмёт', () => {
    const task = after({ personIds: [VERA] });
    expect(seen(task)).toEqual({
      ...{ state: 'waiting', assignee: undefined },
      people: [{ personId: VERA }],
    });
  });

  it('назначена без списка — списка нет и в событии', () => {
    const task = create();
    expect(task.snapshot()).not.toHaveProperty('people');
    const [created] = task.pullEvents();
    expect(created?.payload).not.toHaveProperty('personIds');
  });
});

describe('TaskAr.take', () => {
  it('взял: исполнитель — он, с этого дня; список остался', () => {
    const task = after(PAIR);
    expectOk(task.take(OLEG, T1));
    expect(seen(task)).toEqual({
      state: 'active',
      assignee: { personId: OLEG, how: 'taken', at: T1 },
      people: [{ personId: VERA }, { personId: OLEG }],
    });
    expect(task.details()).toMatchObject({ since: T0, assignee: { at: T1 } });
    expect(task.pullEvents()).toEqual([
      { name: 'projects.task.taken', payload: { no: 2, at: T1, by: OLEG } },
    ]);
  });

  it('отказался — не передумать: и пока ждёт, и когда взял другой', () => {
    for (const acts of [[refuse(VERA)], [refuse(VERA), take(OLEG)]]) {
      refused(after(PAIR, ...acts), take(VERA), 'TASK_ALREADY_DECLINED');
    }
  });

  it('взял сам, взял другой, назначен сам — TASK_TAKEN: чья она', () => {
    const cases = [
      [after(PAIR, take(VERA)), VERA],
      [after(PAIR, take(OLEG)), OLEG],
      [after({ assigneeId: VERA }), VERA],
    ] as const;
    for (const [task, assigneeId] of cases) {
      const { payload } = refused(task, take(VERA), 'TASK_TAKEN');
      expect(payload).toEqual({ assigneeId });
    }
  });

  it('закрыта — TASK_CLOSED, и отказавшемуся, и опоздавшему', () => {
    const cancel: Act = (task) => task.cancel(reason, ANNA, T1);
    const task = after(PAIR, refuse(VERA), take(OLEG), cancel);
    for (const by of [VERA, OLEG]) refused(task, take(by), 'TASK_CLOSED');
  });
});

describe('TaskAr.decline: список', () => {
  it('в списке остался кто-то — ждёт его; в событии — waits', () => {
    const task = after(PAIR);
    expectOk(task.decline(reason, VERA, T1));
    expect(seen(task)).toEqual({
      ...{ state: 'waiting', assignee: undefined },
      people: [declined(VERA), { personId: OLEG }],
    });
    expect(task.snapshot().closed).toBeUndefined();
    const said = { no: 2, at: T1, by: VERA, reason, waits: true };
    expect(task.pullEvents() as readonly object[]).toEqual([
      { name: 'projects.task.declined', payload: said },
    ]);
  });

  it('отказались все, не беря, — закрыта, исполнителя нет', () => {
    const task = after(PAIR, refuse(VERA));
    expectOk(task.decline(reason, OLEG, T2));
    expect(seen(task)).toEqual({
      ...{ state: 'declined', assignee: undefined },
      people: [declined(VERA), declined(OLEG, T2)],
    });
    const closed = { record: 3, by: OLEG, at: T2, reason };
    expect(task.snapshot().closed).toEqual(closed);
    const said = { no: 3, at: T2, by: OLEG, reason };
    expect(task.pullEvents() as readonly object[]).toStrictEqual([
      { name: 'projects.task.declined', payload: said },
    ]);
  });

  it('взял и отказался — снова ждёт; взял второй и отказался — закрыта за ним', () => {
    const task = after(PAIR, take(VERA), refuse(VERA));
    expect(seen(task)).toMatchObject({ state: 'waiting' });
    expect(seen(task).assignee).toBeUndefined();

    expectOk(task.take(OLEG, T1));
    expectOk(task.decline(reason, OLEG, T2));
    expect(seen(task)).toEqual({
      state: 'declined',
      assignee: { personId: OLEG, how: 'taken', at: T1 },
      people: [declined(VERA), declined(OLEG, T2)],
    });
  });

  it('второй раз — TASK_ALREADY_DECLINED, и когда взял другой', () => {
    for (const acts of [[refuse(VERA)], [refuse(VERA), take(OLEG)]]) {
      refused(after(PAIR, ...acts), refuse(VERA), 'TASK_ALREADY_DECLINED');
    }
  });

  it('взял другой — TASK_TAKEN; закрыта — TASK_CLOSED', () => {
    const taken = after(PAIR, take(OLEG));
    const { payload } = refused(taken, refuse(VERA), 'TASK_TAKEN');
    expect(payload).toEqual({ assigneeId: OLEG });
    const done: Act = (task) => task.complete(OLEG, T1);
    const closed = after(PAIR, refuse(VERA), take(OLEG), done);
    for (const by of [VERA, OLEG]) refused(closed, refuse(by), 'TASK_CLOSED');
  });
});

describe('TaskAr.assign', () => {
  const one = { personId: GULNARA, how: 'assigned', at: T2 } as const;
  const from = [
    ['ждёт', after(PAIR), { personIds: [VERA, OLEG] }],
    ['назначена', after({ assigneeId: VERA }), { assigneeId: VERA }],
    [
      ...(['взята', after(PAIR, refuse(VERA), take(OLEG))] as const),
      { assigneeId: OLEG, personIds: [OLEG] },
    ],
  ] as const;

  it.each(from)('%s → назначен другой: списка больше нет', (_, row, was) => {
    const task = TaskAr.restore(row.snapshot());
    expectOk(assign({ assigneeId: GULNARA }, T2)(task));
    expect(seen(task)).toEqual({
      ...{ state: 'active', assignee: one, people: undefined },
    });
    const events: readonly object[] = task.pullEvents();
    expect(events).toMatchObject([{ name: 'projects.task.assigned' }]);
    const [{ payload } = { payload: {} }] = events as { payload: object }[];
    expect(JSON.parse(JSON.stringify(payload))).toEqual({
      ...{ no: row.snapshot().lastRecord + 1, at: T2, by: ANNA, reason },
      ...{ assigneeId: GULNARA, was },
    });
  });

  it.each(from)('%s → другой список: исполнитель снят, ждёт', (_, row, was) => {
    const task = TaskAr.restore(row.snapshot());
    // Кто делал или отказался, назван снова: берёт заново.
    const personIds = [GULNARA, VERA, OLEG, VERA];
    expectOk(assign({ personIds }, T2)(task));
    expect(seen(task)).toEqual({
      ...{ state: 'waiting', assignee: undefined },
      people: [GULNARA, VERA, OLEG].map((personId) => ({ personId })),
    });
    const [event] = task.pullEvents() as readonly { payload: object }[];
    expect(JSON.parse(JSON.stringify(event?.payload))).toEqual({
      ...{ no: row.snapshot().lastRecord + 1, at: T2, by: ANNA, reason },
      ...{ personIds: [GULNARA, VERA, OLEG], was },
    });
    expectOk(task.take(VERA, T2));
  });

  it('нынешний исполнитель, хоть взявший, — TASK_NOTHING_CHANGED', () => {
    const same = assign({ assigneeId: VERA });
    refused(after({ assigneeId: VERA }), same, 'TASK_NOTHING_CHANGED');
    const taken = after(PAIR, take(VERA));
    refused(taken, same, 'TASK_NOTHING_CHANGED');
    expect(seen(taken).assignee?.how).toBe('taken');
  });

  it('те же люди в силе, в любом порядке и хоть уже взяли, — TASK_NOTHING_CHANGED', () => {
    const same = assign({ personIds: [OLEG, VERA, OLEG] });
    refused(after(PAIR), same, 'TASK_NOTHING_CHANGED');
    refused(after(PAIR, take(VERA)), same, 'TASK_NOTHING_CHANGED');
    // Вера отказалась: в силе один Олег.
    const left = after(PAIR, refuse(VERA));
    refused(left, assign({ personIds: [OLEG] }), 'TASK_NOTHING_CHANGED');
  });

  it('список из части людей, шире нынешнего и с отказавшимся — перемена', () => {
    expectOk(assign({ personIds: [VERA] })(after(PAIR)));
    expectOk(assign({ personIds: [VERA, OLEG, GULNARA] })(after(PAIR)));
    expectOk(assign({ personIds: [VERA, GULNARA] })(after(PAIR)));
    const again = after(PAIR, refuse(VERA));
    expectOk(assign(PAIR)(again));
    expectOk(again.take(VERA, T2));
  });

  it('тот же список после отказа зовёт отказавшегося снова — взявший снят', () => {
    const task = after(PAIR, refuse(VERA), take(OLEG));
    expectOk(assign(PAIR, T2)(task));
    expect(seen(task)).toEqual({
      ...{ state: 'waiting', assignee: undefined },
      people: [{ personId: VERA }, { personId: OLEG }],
    });
  });

  it('список из одного назначенного — снимает его: взять он не обязан', () => {
    const task = after({ assigneeId: VERA });
    expectOk(assign({ personIds: [VERA] })(task));
    expect(seen(task)).toMatchObject({ state: 'waiting' });
    expect(seen(task).assignee).toBeUndefined();
  });

  it('взял, назначили другого, вернули — теперь назначен', () => {
    const task = after(PAIR, take(VERA), assign({ assigneeId: OLEG }));
    expectOk(assign({ assigneeId: VERA }, T2)(task));
    expect(seen(task).assignee).toEqual({
      ...{ personId: VERA, how: 'assigned', at: T2 },
    });
  });

  it('закрытой людей не сменить, и на прежнего', () => {
    const task = after({ assigneeId: VERA }, refuse(VERA));
    for (const assigneeId of [VERA, OLEG]) {
      refused(task, assign({ assigneeId }), 'TASK_CLOSED');
    }
  });
});

describe('TaskAr.changeDetails', () => {
  const due = '2027-02-01';
  const change =
    (said: { text?: string; due?: string | null }): Act =>
    (task) =>
      task.changeDetails(said, ANNA, T1);
  const dated = () => {
    const task = after({ assigneeId: VERA });
    expectOk(change({ due })(task));
    return TaskAr.restore(task.snapshot());
  };

  it('в записи — только новое и что было на его месте', () => {
    const task = after({ assigneeId: VERA });
    const steps = [
      [{ text: TEXT, due }, { due }, { due: null }],
      [{ text: 'Написать', due }, { text: 'Написать' }, { text: TEXT }],
      [{ due: null }, { due: null }, { due }],
      [
        { text: TEXT, due },
        { text: TEXT, due },
        { text: 'Написать', due: null },
      ],
    ] as const;
    for (const [said] of steps) expectOk(change(said)(task));
    expect(task.pullEvents() as readonly object[]).toStrictEqual(
      steps.map(([, changed, was], at) => ({
        name: 'projects.task.changed',
        payload: { no: at + 2, at: T1, by: ANNA, ...changed, was },
      })),
    );
    expect(task.details()).toMatchObject({ text: TEXT, due });
  });

  it('срок сняли — поля нет', () => {
    const task = dated();
    expectOk(change({ due: null })(task));
    expect(JSON.stringify(task.snapshot())).not.toContain('due');
  });

  it('пусто, прежнее и снять срок, которого нет, — TASK_NOTHING_CHANGED', () => {
    const bare = after(PAIR);
    for (const said of [{}, { text: TEXT }, { due: null }]) {
      refused(bare, change(said), 'TASK_NOTHING_CHANGED');
    }
    refused(dated(), change({ text: TEXT, due }), 'TASK_NOTHING_CHANGED');
  });

  it('закрытую не поправить, и на прежнее', () => {
    const task = after(PAIR, (t) => t.cancel(reason, ANNA, T1));
    for (const said of [{}, { text: 'Написать' }]) {
      refused(task, change(said), 'TASK_CLOSED');
    }
  });
});

describe('TaskAr: ждущая — открытая', () => {
  it('перемещают, люди прежние', () => {
    const task = after(PAIR);
    expectOk(task.move({ goal: SITE, was: null }, ANNA, T1));
    expect(task.goalId).toBe(SITE.projectId);
    expect(seen(task)).toEqual(seen(after(PAIR)));
  });

  it('выполнена не беря — исполнителя нет, закрыл отметивший', () => {
    const task = after(PAIR);
    expectOk(task.complete(ANNA, T1));
    expect(seen(task)).toEqual({ ...seen(after(PAIR)), state: 'done' });
    expect(task.details().closed).toEqual({ by: ANNA, at: T1 });
  });

  it('отменяют', () => {
    const task = after(PAIR);
    expectOk(task.cancel(reason, ANNA, T1));
    expect(seen(task)).toEqual({ ...seen(after(PAIR)), state: 'cancelled' });
  });
});

describe('TaskAr: кто назван и кому её делать', () => {
  const ALL = [ANNA, VERA, OLEG, GULNARA];
  const cancel: Act = (task) => task.cancel(reason, ANNA, T1);
  const done =
    (by: string): Act =>
    (task) =>
      task.complete(by, T1);
  it.each([
    ['ждёт', after(PAIR), [VERA, OLEG], [VERA, OLEG], []],
    ['один отказался', after(PAIR, refuse(VERA)), [VERA, OLEG], [OLEG], []],
    ['взята', after(PAIR, take(OLEG)), [VERA, OLEG], [OLEG], [OLEG]],
    ['назначена', after({ assigneeId: VERA }), [VERA], [VERA], [VERA]],
    [
      ...(['закрыта', after(PAIR, take(OLEG), cancel)] as const),
      ...([[VERA, OLEG], [], [OLEG]] as const),
    ],
  ] as const)('%s', (_, task, named, doers, assignee) => {
    expect(ALL.filter((id) => task.isNamed(id))).toEqual([...named]);
    expect(task.doerIds).toEqual([...doers]);
    expect(ALL.filter((id) => task.isAssignedTo(id))).toEqual([...assignee]);
  });

  it.each([
    ['ждёт — предложили, а не участвует', after(PAIR), []],
    ['взята', after(PAIR, take(OLEG)), [OLEG]],
    ['взята и выполнена', after(PAIR, take(OLEG), done(OLEG)), [OLEG]],
    ['взята и отменена', after(PAIR, take(OLEG), cancel), [OLEG]],
    ['выполнена не беря', after(PAIR, done(ANNA)), []],
    ['назначена', after({ assigneeId: VERA }), [VERA]],
    ['назначенный отказался', after({ assigneeId: VERA }, refuse(VERA)), []],
  ] as const)('чья работа: %s', (_, task, workers) => {
    expect(ALL.filter((id) => task.isWorkOf(id))).toEqual([...workers]);
  });

  it('люди задачи — и весь список, с отказавшимися', () => {
    const task = after(PAIR, refuse(VERA), take(OLEG));
    expect(new Set(task.peopleIds())).toEqual(new Set([ANNA, VERA, OLEG]));
  });

  it('незнакомое поле у человека в списке — исключение', () => {
    const row = after(PAIR).snapshot();
    const people = [{ personId: VERA, percent: 90 }];
    expect(() => TaskAr.restore({ ...row, people })).toThrow();
  });
});
