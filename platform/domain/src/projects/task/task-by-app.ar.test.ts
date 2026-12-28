import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { type RestateTask, TaskAr, type TaskGoal } from './task.ar';

// Задача приложения: её открывает, меняет и закрывает оно само.

const ID = testUuid('task');
const [POLIS, TEAM] = [testUuid('polis'), testUuid('team')];
const [VERA, OLEG, ANNA] = [
  testUuid('vera'),
  testUuid('oleg'),
  testUuid('anna'),
];
const T0 = Date.UTC(2026, 11, 28);
const T1 = Date.UTC(2027, 0, 11);
const SCHOOL = 'open-school';
const SITE: TaskGoal = { projectId: testUuid('site'), name: 'Сайт' };
const SHOP: TaskGoal = { projectId: testUuid('shop'), name: 'Касса' };

const about = {
  kind: 'joinRequest',
  key: 'group-1:vera',
  refs: { groupId: 'g1', personId: 'p1' },
};
const said = {
  ...about,
  polisId: POLIS,
  text: 'Заявка в группу',
  personIds: [VERA, OLEG],
};
type More = Partial<Omit<Parameters<typeof TaskAr.createByApp>[0], 'uuid'>>;

const open = (more: More = {}) =>
  expectOk(TaskAr.createByApp({ uuid: ID, ...said, ...more }, SCHOOL, T0));
/** Открыта раньше: события открытия уже ушли. */
const stored = (more: More = {}) => TaskAr.restore(open(more).snapshot());
/** Записи о прошлом; вести приложению — в task-notice.ar.test.ts. */
const recorded = (task: TaskAr) =>
  task.pullEvents().filter(({ payload }) => 'no' in payload);
const restate = (task: TaskAr, more: Partial<RestateTask> = {}) =>
  task.restate({ ...said, wasGoal: null, ...more }, T1);

describe('TaskAr.createByApp', () => {
  it('открыта, люди — списком, автора нет; событие — от приложения', () => {
    const times = { since: T0 - 5, expiresAt: T1 };
    const task = open({ goal: SITE, due: '2027-01-15', ...times });

    expect(task.snapshot()).toEqual({
      ...{ uuid: ID, createdAt: T0, updatedAt: T0, version: 0 },
      ...{ polisId: POLIS, goalId: SITE.projectId, text: said.text },
      ...{ due: '2027-01-15', app: { name: SCHOOL, ...about, ...times } },
      people: [{ personId: VERA }, { personId: OLEG }],
      ...{ state: 'open', lastRecord: 1 },
    });
    expect(task.isOpen).toBe(true);
    expect(task.doerIds).toEqual([VERA, OLEG]);
    expect(task.peopleIds()).toEqual([VERA, OLEG]);
    expect(task.app).toEqual({
      ...{ name: SCHOOL, kind: about.kind, key: about.key },
    });
    expect(recorded(task)).toEqual([
      {
        name: 'projects.task.appOpened',
        payload: {
          ...{ no: 1, at: T0, app: SCHOOL, taskKind: about.kind },
          ...{ key: about.key, refs: about.refs, polisId: POLIS, goal: SITE },
          ...{ text: said.text, due: '2027-01-15', ...times },
          personIds: [VERA, OLEG],
        },
      },
    ]);
  });

  it('чего не назвали, того нет; повторы в списке схлопнуты', () => {
    const task = open({ personIds: [VERA, VERA] });
    expect(task.doerIds).toEqual([VERA]);
    const text = JSON.stringify([task.snapshot(), task.pullEvents()]);
    for (const field of ['goal', 'due', 'since', 'expiresAt', 'authorId']) {
      expect(text).not.toContain(`"${field}`);
    }
  });

  it('в ответах «ждёт с» есть всегда: не назвали — день открытия', () => {
    expect(open().details().app).toEqual({
      ...{ name: SCHOOL, ...about, since: T0 },
    });
    const task = open({ since: T0 - 5, expiresAt: T1 });
    expect(task.details()).toMatchObject({
      ...{ since: T0, app: { since: T0 - 5, expiresAt: T1 } },
    });
  });
});

describe('TaskAr.restate', () => {
  it('всё прежнее — ни версии, ни события; порядок людей и refs не в счёт', () => {
    const goal = { ...SITE, name: 'Прежнее имя' };
    const more = { goal: SITE, due: '2027-01-15', expiresAt: T1 };
    const task = stored(more);
    const same = {
      ...{ ...more, wasGoal: goal, personIds: [OLEG, VERA, OLEG] },
      refs: { personId: 'p1', groupId: 'g1' },
    };
    expectErr(restate(task, same), 'TASK_NOTHING_CHANGED');
    expect(task.version).toBe(0);
    expect(task.pullEvents()).toEqual([]);
  });

  it.each([
    [{ text: 'Другое' }, { text: 'Другое' }, { text: said.text }],
    [{ due: '2027-02-01' }, { due: '2027-02-01' }, { due: null }],
    [{ expiresAt: T1 }, { expiresAt: T1 }, { expiresAt: null }],
    [{ goal: SITE }, { goal: SITE }, { goal: null }],
    [{ polisId: TEAM }, { polisId: TEAM }, { polisId: POLIS }],
    [
      { personIds: [ANNA, VERA] },
      { personIds: [ANNA, VERA] },
      { personIds: [VERA, OLEG] },
    ],
    [
      { refs: { groupId: 'g2', personId: 'p1' } },
      { refs: { groupId: 'g2', personId: 'p1' } },
      { refs: about.refs },
    ],
    // Ключ другой, число ключей то же; ключ пропал; ключ добавлен.
    [
      { refs: { groupId: 'g1', userId: 'p1' } },
      { refs: { groupId: 'g1', userId: 'p1' } },
      { refs: about.refs },
    ],
    [
      { refs: { ...about.refs, day: '15' } },
      { refs: { ...about.refs, day: '15' } },
      { refs: about.refs },
    ],
    [
      { refs: { groupId: 'g1' } },
      { refs: { groupId: 'g1' } },
      { refs: about.refs },
    ],
  ])('новое — %j: в событии только оно и что было', (more, changed, was) => {
    const task = stored();
    expectOk(restate(task, more));
    expect(recorded(task)).toEqual([
      {
        name: 'projects.task.appChanged',
        payload: { no: 2, at: T1, app: SCHOOL, ...changed, was },
      },
    ] as never);
    // Записано то же, что с самого начала открыла бы новая.
    const now = task.snapshot();
    const { app, people, text, due, polisId, goalId } = open(more).snapshot();
    const place = { polisId, goalId, due };
    expect(now).toMatchObject({ app, people, text });
    expect(now).toEqual({ ...now, ...place });
    expect(task.version).toBe(1);
  });

  it('не названное снято: срок, миг, цель', () => {
    const task = stored({ goal: SHOP, due: '2027-01-15', expiresAt: T1 });
    expectOk(restate(task, { wasGoal: SHOP }));
    expect(task.pullEvents()).toMatchObject([
      {
        payload: {
          ...{ goal: null, due: null, expiresAt: null },
          was: { goal: SHOP, due: '2027-01-15', expiresAt: T1 },
        },
      },
    ]);
    expect(task.goalId).toBeUndefined();
    expect(task.due).toBeUndefined();
    expect(task.details().app).not.toHaveProperty('expiresAt');
  });

  it('«ждёт с» остаётся прежним', () => {
    const task = stored({ since: T0 - 5 });
    expectOk(restate(task, { text: 'Другое' }));
    expect(task.details().app?.since).toBe(T0 - 5);
  });

  it('место в списках — по дню, с которого ждёт; не назван — по дню открытия', () => {
    expect(open({ since: T0 - 5 }).waitsSince).toBe(T0 - 5);
    expect(open().waitsSince).toBe(T0);
    const content = { uuid: ID, polisId: POLIS, text: 'Позвонить' };
    const errand = TaskAr.create({ ...content, assigneeId: OLEG }, VERA, T0);
    expect(expectOk(errand).waitsSince).toBe(T0);
  });

  it('кому впервые: те, кого в списке не было, по разу', () => {
    expect(stored().newcomers([ANNA, VERA, ANNA])).toEqual([ANNA]);
    expect(stored().newcomers([OLEG])).toEqual([]);
  });

  it('закрытую не меняет', () => {
    const task = stored();
    expectOk(task.close('expired', T1));
    task.pullEvents();
    const { payload } = expectErr(
      restate(task, { text: 'Другое' }),
      'TASK_CLOSED',
    );
    expect(payload).toEqual({ state: 'expired' });
    expect(task.pullEvents()).toEqual([]);
  });
});

describe('TaskAr.close', () => {
  it.each(['done', 'declined', 'expired', 'cancelled'] as const)(
    '%s: исход, день и автор-приложение; второй раз — TASK_CLOSED',
    (outcome) => {
      const task = stored();
      expectOk(task.close(outcome, T1));
      expect(task.snapshot()).toMatchObject({ state: outcome, version: 1 });
      expect(task.snapshot().closed).toEqual({ record: 2, at: T1 });
      expect(task.details().closed).toEqual({ at: T1 });
      expect(task.isOpen).toBe(false);
      expect(task.doerIds).toEqual([]);
      expect(task.peopleIds()).toEqual([VERA, OLEG]);
      const all = [VERA, OLEG, ANNA];
      expect(all.filter((id) => task.isWorkOf(id))).toEqual([VERA, OLEG]);
      expect(recorded(task)).toEqual([
        {
          name: 'projects.task.appClosed',
          payload: { no: 2, at: T1, app: SCHOOL, outcome },
        },
      ]);

      const { payload } = expectErr(task.close('done', T1), 'TASK_CLOSED');
      expect(payload).toEqual({ state: outcome });
      expect(task.version).toBe(1);
    },
  );
});

describe('задача приложения из прошлого', () => {
  const [day, end] = ['2026-05-04', '2026-05-11'];
  const began = { day, imported: true };
  const ended = { day: end, imported: true };

  it('день начала и конца — рядом с днём записи: в задаче, событиях и ответе', () => {
    const task = open({ happened: began });
    expectOk(task.close('done', T1, ended));

    expect(task.snapshot()).toMatchObject({
      ...{ createdAt: T0, happened: began, state: 'done' },
      closed: { record: 2, at: T1, happened: ended },
    });
    expect(task.details()).toMatchObject({
      ...{ since: T0, happened: began },
      closed: { at: T1, happened: ended },
    });
    expect(recorded(task)).toMatchObject([
      { payload: { no: 1, at: T0, app: SCHOOL, happened: began } },
      { payload: { no: 2, at: T1, app: SCHOOL, happened: ended } },
    ]);
  });

  it('вестей о прошлом нет: ни «досталась», ни «закрыта»', () => {
    const task = open({ happened: began });
    expectOk(task.close('cancelled', T1, ended));
    const events = task.pullEvents();
    expect(events.map(({ name }) => String(name))).toEqual([
      'projects.task.appOpened',
      'projects.task.appClosed',
    ]);
  });

  it('у живой задачи этих полей нет', () => {
    const task = open();
    expectOk(task.close('done', T1));
    expect(JSON.stringify(task.snapshot())).not.toContain('happened');
    expect(JSON.stringify(task.details())).not.toContain('happened');
    expect(JSON.stringify(recorded(task))).not.toContain('happened');
  });
});

describe('схема задачи: автор — человек или приложение', () => {
  const human = expectOk(
    TaskAr.create(
      { uuid: ID, polisId: POLIS, text: 'Позвонить', assigneeId: VERA },
      ANNA,
      T0,
    ),
  );
  const { authorId: _, ...nobody } = human.snapshot();

  it('оба, ни одного, закрывший не тот — исключение', () => {
    const closed = stored();
    expectOk(closed.close('done', T1));
    const row = closed.snapshot();
    const over = { record: 2, at: T1 };
    for (const wrong of [
      nobody,
      { ...open().snapshot(), authorId: ANNA },
      { ...row, closed: { ...over, by: ANNA } },
      { ...human.snapshot(), state: 'done' as const, closed: over },
    ]) {
      expect(() => TaskAr.restore(wrong)).toThrow('приложение');
    }
  });

  it('у поручения приложения нет, и приложение его не меняет', () => {
    expect(human.app).toBeUndefined();
    expect(human.details()).not.toHaveProperty('app');
    expect(() => restate(human)).toThrow('поручение');
    expect(() => human.close('done', T1)).toThrow('поручение');
  });
});
