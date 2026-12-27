import { describe, expect, it } from 'bun:test';
import type { ObjectRecord } from '@polis/kernel';
import { testUuid } from 'dmg-core/testing';
import { HistoryAr } from './history.ar';

// Отборы и слова. Как запись каждого вида видит читатель — тест операции.

const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
const OLEG = testUuid('oleg');
const ANNA = testUuid('anna');
const ID = testUuid('object');
const day = (date: number) => Date.UTC(2027, 0, date);

/** Автор — uuid человека, а у записи приложения — `null`. */
type Row = readonly [
  kind: string,
  date: number,
  by: string | null,
  said?: object,
];

/** История объекта: номера по порядку. */
const historyOf = (object: string, rows: readonly Row[]) => {
  const [first, ...rest] = rows.map(
    ([kind, date, by, said], i): ObjectRecord => ({
      ...{ object, kind, no: i + 1, at: day(date) },
      ...(by === null ? { app: 'open-school' } : { by }),
      ...said,
    }),
  );
  if (!first) throw new Error('история без записей');
  return HistoryAr.restore(ID, [first, ...rest]);
};

const basis = 'так решили';
/** Руководит Нурболат, с записи 6 — Вера; Олег принял и ушёл. */
const company = () =>
  historyOf('polis', [
    ['registered', 1, LEADER, { name: 'u7', personId: LEADER }],
    ['accepted', 2, LEADER, { personId: VERA, voice: true, basis }],
    ['organizerAdded', 3, LEADER, { personId: VERA, basis }],
    ['accepted', 3, VERA, { personId: OLEG, voice: false, basis }],
    ['renamed', 4, OLEG, { name: 'u8', was: { name: 'u7' } }],
    [
      'leaderChanged',
      5,
      OLEG,
      { personId: VERA, previousLeaderId: LEADER, basis },
    ],
    ['left', 6, OLEG, { personId: OLEG }],
  ]);

const stage = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
/** Проект ведёт Вера, с записи 3 — Олег; записывает не тот, кто ведёт. */
const project = () =>
  historyOf('project', [
    ['created', 1, LEADER, { name: 'Сайт', result: 'Есть', managerId: VERA }],
    ['stageAdded', 2, LEADER, { stage: 1, ...stage }],
    [
      'managerAssigned',
      3,
      LEADER,
      { managerId: OLEG, reason: 'болеет', was: { managerId: VERA } },
    ],
    [
      'wordsCorrected',
      4,
      LEADER,
      {
        ...{ record: 3, field: 'reason', text: 'уехала' },
        was: { text: 'болеет' },
      },
    ],
    ['stageRemoved', 5, OLEG, { stage: 1, reason: 'болеет' }],
  ]);

const numbers = (history: HistoryAr, filter = {}) =>
  history.list(filter).records.map(({ no }) => no);

describe('HistoryAr.list: отборы', () => {
  it('не названо ничего — все записи по порядку', () => {
    expect(numbers(company())).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(company().list().object).toBe('polis');
    expect(numbers(project())).toEqual([1, 2, 3, 4, 5]);
    expect(project().list().object).toBe('project');
  });

  it('человек компании: регистрация, выход, обе стороны смены руководителя; автор чужой записи — нет', () => {
    expect(numbers(company(), { personId: LEADER })).toEqual([1, 6]);
    expect(numbers(company(), { personId: VERA })).toEqual([2, 3, 6]);
    expect(numbers(company(), { personId: OLEG })).toEqual([4, 7]);
  });

  it('человек проекта: кого поставили вести и кого сменили', () => {
    expect(numbers(project(), { personId: VERA })).toEqual([1, 3]);
    expect(numbers(project(), { personId: OLEG })).toEqual([3]);
    expect(numbers(project(), { personId: LEADER })).toEqual([]);
  });

  it('принимающий: и новый, и прежний, и снятый передачей; «никого» — не человек', () => {
    const reason = 'так';
    const history = historyOf('project', [
      [
        'created',
        1,
        LEADER,
        { name: 'Сайт', result: 'Есть', managerId: LEADER },
      ],
      ...[
        [VERA, null],
        [OLEG, VERA],
        [null, OLEG],
        [VERA, null],
      ].map(
        ([acceptorId, was], at): Row => [
          ...(['acceptorAssigned', 2 + at, LEADER] as const),
          { acceptorId, reason, was: { acceptorId: was } },
        ],
      ),
      ['changed', 6, LEADER, { acceptorId: null, was: { acceptorId: VERA } }],
      ['changed', 7, LEADER, { name: 'Портал', was: { name: 'Сайт' } }],
    ]);
    expect(numbers(history, { personId: VERA })).toEqual([2, 3, 5, 6]);
    expect(numbers(history, { personId: OLEG })).toEqual([3, 4]);
    expect(new Set(history.peopleIds())).toEqual(new Set([LEADER, VERA, OLEG]));
  });

  it('цели дали свой полис: и кто ведёт, и кто вёл, и снятый принимающий', () => {
    const ownPolis = { polisId: testUuid('team'), name: 'Команда' };
    const given = { ownPolis, managerId: VERA, acceptorId: null };
    const was = { managerId: OLEG, acceptorId: LEADER };
    const by = testUuid('marat');
    const history = historyOf('project', [
      ['ownPolisGiven', 1, by, { ...given, reason: 'выросла', was }],
    ]);
    for (const personId of [VERA, OLEG, LEADER]) {
      expect(numbers(history, { personId })).toEqual([1]);
    }
    expect(numbers(history, { personId: by })).toEqual([]);
    expect(new Set(history.peopleIds())).toEqual(
      new Set([by, VERA, OLEG, LEADER]),
    );
  });

  it('запись приложения: находится по тому, кто в ней назван', () => {
    const excluded = { personId: VERA, basis };
    const school = historyOf('polis', [
      ['registered', 1, LEADER, { name: 'u7', personId: LEADER }],
      ['excluded', 2, null, excluded],
    ]);
    expect(school.list({ personId: VERA }).records).toEqual([
      {
        ...{ kind: 'excluded', no: 2, at: day(2), app: 'open-school' },
        ...{ personId: VERA, basis: { text: basis, at: day(2) } },
      },
    ]);
    // Автора-человека у неё нет: спрашивать о нём некого.
    expect(school.peopleIds()).toEqual([LEADER, LEADER, VERA]);
  });

  it('задача приложения: и названные, и кого в списке не стало; автора нет', () => {
    const about = { taskKind: 'joinRequest', key: 'k1', refs: { id: 'g1' } };
    const place = { polisId: testUuid('polis'), text: 'Заявка' };
    const task = historyOf('task', [
      ['appOpened', 1, null, { ...about, ...place, personIds: [VERA] }],
      [
        ...(['appChanged', 2, null] as const),
        { personIds: [OLEG], was: { personIds: [VERA] } },
      ],
      ['appChanged', 3, null, { due: null, was: { due: '2027-01-15' } }],
      ['appClosed', 4, null, { outcome: 'expired' }],
    ]);
    expect(numbers(task, { personId: VERA })).toEqual([1, 2]);
    expect(numbers(task, { personId: OLEG })).toEqual([2]);
    expect(new Set(task.peopleIds())).toEqual(new Set([VERA, OLEG]));
  });

  it('задача: поставлена — запись об исполнителе, а не об авторе', () => {
    const task = historyOf('task', [
      [
        'created',
        1,
        LEADER,
        { polisId: ID, text: 'Позвонить', assigneeId: VERA },
      ],
      ['cancelled', 2, OLEG, { reason: 'не нужно' }],
    ]);
    expect(task.list().object).toBe('task');
    expect(numbers(task, { personId: VERA })).toEqual([1]);
    expect(numbers(task, { personId: LEADER })).toEqual([]);
    expect(task.peopleIds()).toEqual([LEADER, VERA, OLEG]);
    expect(task.list().records[1]).toMatchObject({
      reason: { text: 'не нужно', at: day(2) },
    });
  });

  it('задача: названные, новые и прежние; взял и отказался — автор записи', () => {
    const was = { assigneeId: OLEG, personIds: [OLEG, VERA] };
    const why = { reason: 'так' };
    const task = historyOf('task', [
      [
        'created',
        1,
        LEADER,
        { polisId: ID, text: 'Позвонить', personIds: [VERA, OLEG] },
      ],
      ['taken', 2, OLEG, {}],
      ['assigned', 3, LEADER, { ...why, personIds: [ANNA], was }],
      ['declined', 4, ANNA, { ...why, waits: true }],
      ['assigned', 5, OLEG, { ...why, assigneeId: VERA, was: {} }],
      ['changed', 6, VERA, { text: 'Написать', was: { text: 'Позвонить' } }],
      ['completed', 7, VERA, {}],
    ]);
    expect(numbers(task, { personId: VERA })).toEqual([1, 3, 5]);
    expect(numbers(task, { personId: OLEG })).toEqual([1, 2, 3]);
    expect(numbers(task, { personId: ANNA })).toEqual([3, 4]);
    expect(numbers(task, { personId: LEADER })).toEqual([]);
    const all = new Set([LEADER, VERA, OLEG, ANNA]);
    expect(new Set(task.peopleIds())).toEqual(all);
  });

  it('цель переместили и задача стала целью — ни о ком; цель из задачи — о руководителе', () => {
    const task = historyOf('task', [['became', 1, LEADER, { projectId: ID }]]);
    expect(numbers(task, { personId: LEADER })).toEqual([]);
    expect(task.peopleIds()).toEqual([LEADER]);

    const fromTask = { taskId: ID, text: 'Позвонить' };
    const goal = { name: 'Сайт', result: 'Есть', managerId: VERA };
    const history = historyOf('project', [
      ['created', 1, LEADER, { ...goal, current: true, fromTask }],
      ['changed', 2, OLEG, { current: false, was: { current: true } }],
    ]);
    expect(numbers(history, { personId: VERA })).toEqual([1]);
    expect(numbers(history, { personId: LEADER })).toEqual([]);
    expect(numbers(history, { personId: OLEG })).toEqual([]);
  });

  it('прежний исполнитель назван и там, где списка не было', () => {
    const said = { personIds: [VERA], reason: 'так' };
    const task = historyOf('task', [
      ['assigned', 1, LEADER, { ...said, was: { assigneeId: OLEG } }],
    ]);
    expect(numbers(task, { personId: OLEG })).toEqual([1]);
    expect(task.peopleIds()).toContain(OLEG);
  });

  it('с мига — и сама запись этого мига, с её номером', () => {
    expect(numbers(company(), { since: day(3) })).toEqual([3, 4, 5, 6, 7]);
    expect(numbers(company(), { since: day(3) + 1 })).toEqual([5, 6, 7]);
    expect(numbers(project(), { since: day(6) })).toEqual([]);
  });

  it('оба отбора вместе', () => {
    const filter = { personId: VERA, since: day(3) };
    expect(numbers(company(), filter)).toEqual([3, 6]);
  });
});

describe('HistoryAr.list: слова', () => {
  it('исправленное видно и тогда, когда самого исправления в отборе нет', () => {
    const [, assigned] = project().list({ personId: VERA }).records;
    expect(assigned).toMatchObject({
      no: 3,
      reason: {
        text: 'уехала',
        at: day(4),
        previous: [{ text: 'болеет', at: day(3) }],
      },
      was: { managerId: VERA },
    });
  });

  it('те же слова другой записи — прежние; самого исправления — как записаны', () => {
    const [, , , fix, removed] = project().list().records;
    expect(fix).toMatchObject({ text: 'уехала', was: { text: 'болеет' } });
    expect(removed).toMatchObject({ reason: { text: 'болеет', at: day(5) } });
  });

  it('слов не назвали — поля нет', () => {
    expect(company().list().records.at(-1)).not.toHaveProperty('basis');
  });
});

describe('HistoryAr.peopleIds', () => {
  it('авторы и все названные, прежние руководители — тоже', () => {
    expect(new Set(company().peopleIds())).toEqual(
      new Set([LEADER, VERA, OLEG]),
    );
    // Веру называют только заведение проекта и смена руководителя.
    const handed = historyOf('project', [
      [
        'managerAssigned',
        1,
        LEADER,
        { managerId: OLEG, reason: 'болеет', was: { managerId: VERA } },
      ],
    ]);
    expect(new Set(handed.peopleIds())).toEqual(new Set([LEADER, OLEG, VERA]));
  });
});
