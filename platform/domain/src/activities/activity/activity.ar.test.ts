import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { ActivityAr, type Editing, type Marking } from './activity.ar';
import {
  ACTIVITY,
  ALIEN,
  AUTHOR,
  activityInput,
  after,
  FINE,
  FIX,
  GOAL,
  MARK,
  MENTOR,
  marking,
  NOW,
  openedActivity,
  PEER,
  POLIS,
  SCHOOL,
  T0,
  VERA,
} from './activity.fixture';

const by = VERA;
const personOf = (activity: ActivityAr, personId = VERA) =>
  activity.people.find((each) => each.personId === personId);
const mark = (activity: ActivityAr, said: Marking, from?: string) =>
  expectOk(activity.mark(said, { at: NOW, by: from }));
/** Отметки по порядку, каждая принята. */
const marked = (...said: Marking[]) => {
  const activity = openedActivity();
  for (const each of said) {
    expect(mark(activity, each, by).changed).toBe(true);
  }
  return activity;
};
const people = (count: number, from = 0) =>
  Array.from({ length: count }, (_, at) => ({
    ...{ personId: testUuid(`p-${from + at}`), as: PEER },
  }));

describe('ActivityAr.create', () => {
  it('хранит названное; каждого позвал тот, кто завёл', () => {
    const activity = openedActivity();
    const { activityId: _, people: __, ...said } = activityInput;
    expect(activity.details()).toEqual({
      ...{ activityId: ACTIVITY, app: SCHOOL, polisId: POLIS, ...said },
      ...{ openedAt: T0, openedBy: AUTHOR },
      people: [
        {
          ...{ personId: VERA, as: PEER, invitedAt: T0, invitedBy: AUTHOR },
          ...{ state: 'invited', since: T0, marks: [] },
        },
        {
          ...{ personId: MARK, as: MENTOR, invitedAt: T0, invitedBy: AUTHOR },
          ...{ state: 'invited', since: T0, marks: [] },
        },
      ],
    } as never);
  });

  it('повтор — по приложению, делу и виду; прочее не в счёт', () => {
    const activity = openedActivity();
    const about = { kind: 'project', id: GOAL } as const;
    const same = { app: SCHOOL, about, kind: 'review' };
    expect(activity.isSame(same)).toBe(true);
    for (const other of [
      { app: 'u7' },
      { about: { ...about, id: testUuid('other') } },
      { about: { ...about, kind: 'task' as const } },
      { kind: 'pair' },
    ]) {
      expect(activity.isSame({ ...same, ...other })).toBe(false);
    }
  });
});

describe('invite', () => {
  it('добавляет только новых, прежних не трогает', () => {
    const activity = marked(marking('taken', 1));
    const before = personOf(activity);
    const invited = activity.invite(
      [
        { personId: VERA, as: MENTOR },
        { personId: ALIEN, as: PEER },
      ],
      { at: after(5) },
    );
    expect(expectOk(invited)).toEqual([ALIEN]);
    expect(personOf(activity)).toEqual(before as never);
    const added = personOf(activity, ALIEN);
    expect(added).toMatchObject({ state: 'invited', since: after(5) });
    expect(added).not.toHaveProperty('invitedBy');
  });

  it('все уже в списке — запись не меняется', () => {
    const activity = openedActivity();
    const before = activity.snapshot();
    const again = activity.invite([{ personId: VERA, as: PEER }], { at: NOW });
    expect(expectOk(again)).toEqual([]);
    expect(activity.snapshot()).toEqual(before);
  });

  it('пришедшего самого потом не «зовут»', () => {
    const activity = openedActivity();
    const said = marking('taken', 1, { personId: ALIEN, as: PEER });
    mark(activity, said, ALIEN);
    const again = [{ personId: ALIEN, as: MENTOR }];
    expect(expectOk(activity.invite(again, { at: NOW }))).toEqual([]);
    expect(personOf(activity, ALIEN)).not.toHaveProperty('invitedAt');
  });

  it('500 человек — можно, 501 — отказ, и не записан никто', () => {
    const activity = openedActivity({ people: people(499) });
    const two = people(2, 499);
    expectErr(activity.invite(two, { at: NOW }), 'ACTIVITY_TOO_MANY');
    expect(activity.people).toHaveLength(499);
    expectOk(activity.invite(two.slice(0, 1), { at: NOW }));
    expect(activity.people).toHaveLength(500);
    // Кто уже в списке, места не занимает.
    expectOk(activity.invite(two.slice(0, 1), { at: NOW }));
    const extra = { personId: ALIEN, as: PEER };
    const taken = activity.mark(marking('taken', 1, extra), { at: NOW });
    expectErr(taken, 'ACTIVITY_TOO_MANY');
    expect(activity.people).toHaveLength(500);
  });
});

/** Как человек оказался в каждом состоянии. */
const PATHS = {
  invited: [],
  taken: [marking('taken', 10)],
  declined: [marking('declined', 10)],
  done: [marking('done', 10, { answer: FIX })],
  again: [marking('done', 9, { answer: FIX }), marking('again', 10)],
} as const;
type From = keyof typeof PATHS;

describe('mark: что меняет', () => {
  it.each([
    ['taken', 'invited', true],
    ['taken', 'declined', true],
    ['taken', 'taken', false],
    ['taken', 'done', false],
    ['taken', 'again', false],
    ['done', 'invited', true],
    ['done', 'taken', true],
    ['done', 'declined', true],
    ['done', 'again', true],
    ['done', 'done', false],
    ['again', 'done', true],
    ['again', 'invited', false],
    ['again', 'taken', false],
    ['again', 'declined', false],
    ['again', 'again', false],
    ['declined', 'invited', true],
    ['declined', 'taken', true],
    ['declined', 'again', true],
    ['declined', 'done', false],
    ['declined', 'declined', false],
  ] as const)('%s, когда %s, — %p', (state, from: From, changed) => {
    const activity = marked(...PATHS[from]);
    const before = personOf(activity);
    const res = mark(activity, marking(state, 20), by);
    const person = personOf(activity);
    expect(res).toMatchObject({
      ...{ changed, state: changed ? state : from },
      since: person?.since,
    } as never);
    if (!changed) {
      expect(person).toEqual(before as never);
      return;
    }
    expect(person).toMatchObject({ state, since: after(20) });
    expect(person?.marks.at(-1)).toEqual({ state, at: after(20), by });
    expect(person?.marks).toHaveLength(PATHS[from].length + 1);
  });

  it('не изменилось — версия записи та же', () => {
    const activity = marked(...PATHS.taken);
    const before = activity.snapshot();
    mark(activity, marking('taken', 30));
    expect(activity.snapshot()).toEqual(before);
  });

  it('роль и приглашение от отметок не меняются', () => {
    const activity = marked(marking('taken', 1, { as: MENTOR }));
    expect(personOf(activity)).toMatchObject({
      ...{ as: PEER, invitedAt: T0, invitedBy: AUTHOR },
    });
  });

  it('отметило приложение — by нет', () => {
    const activity = openedActivity();
    mark(activity, marking('taken', 1));
    expect(personOf(activity)?.marks).toEqual([
      { state: 'taken', at: after(1) },
    ]);
  });
});

describe('mark: миг', () => {
  it('не назван или позже нынешнего — сейчас', () => {
    for (const at of [undefined, NOW + 1]) {
      const activity = openedActivity();
      const { at: _, ...said } = marking('taken', 0);
      const res = mark(activity, { ...said, ...(at && { at }) });
      expect(res).toEqual({ changed: true, state: 'taken', since: NOW });
    }
  });

  it('раньше открытия — можно: ревью до первой просьбы тоже помощь', () => {
    const activity = marked(marking('done', -60, { answer: FINE }));
    expect(personOf(activity)?.since).toBe(after(-60));
  });

  it.each([
    [9, false],
    [10, true],
    [11, true],
  ])('again: сделал на 10-й минуте, просят на %d-й — %p', (minute, changed) => {
    const activity = marked(...PATHS.done);
    expect(mark(activity, marking('again', minute)).changed).toBe(changed);
  });

  it.each([
    [9, false],
    [10, true],
    [11, true],
  ])(
    'done после again на 10-й минуте, ревью на %d-й — %p',
    (minute, changed) => {
      const activity = marked(...PATHS.again);
      const said = marking('done', minute, { answer: FINE });
      expect(mark(activity, said).changed).toBe(changed);
    },
  );

  it.each([
    [9, false],
    [10, true],
    [11, true],
  ])('другой ответ поверх ответа на 10-й, на %d-й — %p', (minute, changed) => {
    const activity = marked(...PATHS.done);
    const said = marking('done', minute, { answer: FINE });
    expect(mark(activity, said).changed).toBe(changed);
  });

  it('старое ревью не проходит и после отказа', () => {
    const activity = marked(...PATHS.again, marking('declined', 12));
    const old = marking('done', 8, { answer: FINE });
    expect(mark(activity, old)).toMatchObject({
      ...{ changed: false, state: 'declined' },
    });
  });
});

describe('mark: ответ', () => {
  it('пришёл после «Сделано» — дописан в ту же отметку: by прежний, at названный', () => {
    // Человек нажал на 20-й минуте, а ревью на GitHub стояло с 15-й.
    const activity = marked(marking('done', 20));
    expect(personOf(activity)).not.toHaveProperty('answer');
    const res = mark(activity, marking('done', 15, { answer: FIX }));
    expect(res).toEqual({
      ...{ changed: true, state: 'done', since: after(15), answer: FIX },
    });
    expect(personOf(activity)?.marks).toEqual([
      { state: 'done', at: after(15), by, answer: FIX },
    ]);
  });

  it('дописанный тоже не старше последнего again', () => {
    const activity = marked(...PATHS.again, marking('done', 20));
    const old = marking('done', 9, { answer: FIX });
    expect(mark(activity, old).changed).toBe(false);
    const fresh = marking('done', 11, { answer: FINE });
    expect(mark(activity, fresh).changed).toBe(true);
    expect(personOf(activity)?.marks).toHaveLength(3);
  });

  it('другой поверх ответа — новая отметка; вернулся к первому — третья', () => {
    const activity = marked(
      marking('done', 10, { answer: FIX }),
      marking('done', 20, { answer: FINE }),
      marking('done', 30, { answer: FIX }),
    );
    expect(personOf(activity)).toMatchObject({
      ...{ state: 'done', since: after(30), answer: FIX },
      marks: [
        { answer: FIX, at: after(10) },
        { answer: FINE, at: after(20) },
        { answer: FIX, at: after(30) },
      ],
    });
  });

  it('тот же, и с другой подписью, или не назван — ничего не меняет', () => {
    const activity = marked(...PATHS.done);
    for (const answer of [FIX, { ...FIX, label: 'Иначе' }, undefined]) {
      const res = mark(activity, marking('done', 20, answer && { answer }));
      expect(res).toEqual({
        ...{ changed: false, state: 'done', since: after(10), answer: FIX },
      });
    }
  });

  it('again после «Сделано» без ответа — новая отметка, а не дописанный ответ', () => {
    const activity = marked(marking('done', 10), marking('again', 20));
    expect(personOf(activity)).toMatchObject({
      ...{ state: 'again', since: after(20) },
      marks: [
        { state: 'done', at: after(10) },
        { state: 'again', at: after(20) },
      ],
    });
  });

  it('again его снимает, прежний остаётся в отметках', () => {
    const activity = marked(...PATHS.again);
    expect(personOf(activity)).not.toHaveProperty('answer');
    expect(personOf(activity)?.marks[0]).toMatchObject({ answer: FIX });
    // «Сделано» без ответа: пусто, пока его не допишут.
    mark(activity, marking('done', 20));
    expect(personOf(activity)).toMatchObject({ state: 'done' });
    expect(personOf(activity)).not.toHaveProperty('answer');
  });
});

it('роль названа, а человек уже в списке — второй раз его не заводит', () => {
  const activity = openedActivity();
  const ids = activity.people.map((each) => each.personId);
  mark(activity, marking('taken', 5, { as: MENTOR }), by);
  expect(activity.people.map((each) => each.personId)).toEqual(ids);
  expect(personOf(activity)).toMatchObject({ as: PEER, state: 'taken' });
});

describe('mark: человека в списке нет', () => {
  it.each(['taken', 'done'] as const)(
    '%s добавляет его с ролью, приглашения нет',
    (state) => {
      const activity = openedActivity();
      const said = marking(state, 5, { personId: ALIEN, as: PEER });
      const res = mark(activity, said, ALIEN);
      expect(res).toEqual({ changed: true, state, since: after(5) });
      expect(personOf(activity, ALIEN)).toEqual({
        ...{ personId: ALIEN, as: PEER, state, since: after(5) },
        marks: [{ state, at: after(5), by: ALIEN }],
      });
    },
  );

  it.each(['taken', 'done'] as const)('%s без роли — отказ', (state) => {
    const activity = openedActivity();
    const said = marking(state, 5, { personId: ALIEN });
    const res = activity.mark(said, { at: NOW });
    const error = expectErr(res, 'ACTIVITY_ROLE_NEEDED');
    expect(error.payload).toEqual({ personId: ALIEN });
    expect(activity.people).toHaveLength(2);
  });

  it.each(['again', 'declined'] as const)(
    '%s ничего не меняет, и роль не нужна',
    (state) => {
      const activity = openedActivity();
      const said = marking(state, 5, { personId: ALIEN });
      expect(mark(activity, said)).toEqual({ changed: false });
      expect(activity.people).toHaveLength(2);
    },
  );
});

describe('sayAbsent', () => {
  const absent = (activity: ActivityAr, personId = VERA, minutes = 30) =>
    activity.sayAbsent({ at: after(minutes), by: personId });
  const foreign = (minutes: number, more: Partial<Marking> = {}) =>
    marking('done', minutes, more);

  it.each([
    ['другой человек', AUTHOR],
    ['приложение', undefined],
  ])('«сделал» поставил не он, а %s — «меня не было»', (_name, from) => {
    const activity = openedActivity();
    mark(activity, foreign(10, { answer: FINE }), from);
    expect(expectOk(absent(activity))).toBe(true);
    const person = personOf(activity);
    expect(person).toMatchObject({ state: 'absent', since: after(30) });
    expect(person).not.toHaveProperty('answer');
    expect(person?.marks).toEqual([
      {
        ...{ state: 'done', at: after(10), answer: FINE },
        ...(from && { by: from }),
      },
      { state: 'absent', at: after(30), by },
    ]);
  });

  it.each<[string, readonly Marking['state'][]]>([
    ['просят снова', ['again']],
    ['просили снова, отказался', ['again', 'declined']],
    ['просили снова, отказался, взял', ['again', 'declined', 'taken']],
  ])('после чужого «сделал» %s — тоже можно', (_name, states) => {
    const activity = openedActivity();
    mark(activity, foreign(10), AUTHOR);
    for (const [at, state] of states.entries()) {
      expect(mark(activity, marking(state, 20 + at), by).changed).toBe(true);
    }
    expect(expectOk(absent(activity))).toBe(true);
    expect(personOf(activity)?.marks).toHaveLength(states.length + 2);
  });

  it('повтор — false, запись та же', () => {
    const activity = openedActivity();
    mark(activity, foreign(10), AUTHOR);
    expectOk(absent(activity));
    const before = activity.snapshot();
    expect(expectOk(absent(activity, VERA, 40))).toBe(false);
    expect(activity.snapshot()).toEqual(before);
  });

  it.each<[string, readonly (readonly [Marking, string?])[]]>([
    ['только зовут', []],
    ['взял', [[marking('taken', 1), AUTHOR]]],
    ['отказался', [[marking('declined', 1), AUTHOR]]],
    ['сделал сам', [[foreign(1), VERA]]],
    [
      'сделал сам, просят снова',
      [
        [foreign(1), VERA],
        [marking('again', 2), AUTHOR],
      ],
    ],
    [
      'сделал сам, а ответ дочитало приложение',
      [[foreign(5), VERA], [foreign(4, { answer: FIX })]],
    ],
    [
      'первое «сделал» — чужое, последнее — своё',
      [
        [foreign(1, { answer: FIX }), AUTHOR],
        [foreign(2, { answer: FINE }), VERA],
      ],
    ],
  ])('%s — ACTIVITY_NOT_MARKED, запись та же', (_name, said) => {
    const activity = openedActivity();
    for (const [each, from] of said) mark(activity, each, from);
    const before = activity.snapshot();
    expectErr(absent(activity), 'ACTIVITY_NOT_MARKED');
    expect(activity.snapshot()).toEqual(before);
  });

  it('поверх своего «сделал» — чужое с другим ответом: последнее не его', () => {
    const activity = openedActivity();
    mark(activity, foreign(1, { answer: FIX }), VERA);
    mark(activity, foreign(2, { answer: FINE }));
    expect(expectOk(absent(activity))).toBe(true);
  });

  it('ответ к чужому «сделал» дописал он сам — отметка всё равно чужая', () => {
    const activity = openedActivity();
    mark(activity, foreign(1), AUTHOR);
    expect(mark(activity, foreign(2, { answer: FINE }), VERA).changed).toBe(
      true,
    );
    const done = { state: 'done', at: after(2), by: AUTHOR, answer: FINE };
    expect(personOf(activity)?.marks).toEqual([done]);
    expect(expectOk(absent(activity))).toBe(true);
  });

  it('его нет в списке — ACTIVITY_NOT_MARKED; соседа не трогает', () => {
    const activity = openedActivity();
    mark(activity, foreign(10), AUTHOR);
    expectErr(absent(activity, ALIEN), 'ACTIVITY_NOT_MARKED');
    expectErr(absent(activity, MARK), 'ACTIVITY_NOT_MARKED');
    expect(personOf(activity)?.state).toBe('done');
  });

  it.each(['done', 'failed', 'cancelled'] as const)(
    'после конца — можно: %s',
    (outcome) => {
      const activity = openedActivity();
      mark(activity, foreign(10), AUTHOR);
      expectOk(activity.close({ outcome }, { at: after(20) }));
      expect(expectOk(absent(activity))).toBe(true);
      expect(expectOk(absent(activity))).toBe(false);
      expect(activity.closed).toEqual({ outcome, at: after(20) });
      expectErr(absent(activity, MARK), 'ACTIVITY_NOT_MARKED');
    },
  );

  describe('дальше', () => {
    const gone = () => {
      const activity = openedActivity();
      mark(activity, foreign(10), AUTHOR);
      expectOk(absent(activity));
      return activity;
    };

    it.each([
      ['taken', VERA, false],
      ['again', VERA, false],
      ['declined', VERA, false],
      ['done', VERA, true],
      ['taken', AUTHOR, false],
      ['again', AUTHOR, false],
      ['declined', AUTHOR, false],
      ['done', AUTHOR, false],
      ['taken', undefined, false],
      ['again', undefined, false],
      ['declined', undefined, false],
      ['done', undefined, false],
    ] as const)('%s от %s — %p', (state, from, changed) => {
      const activity = gone();
      const before = activity.snapshot();
      const res = mark(activity, marking(state, 40), from);
      expect(res).toEqual({
        ...{ changed, state: changed ? 'done' : 'absent' },
        since: after(changed ? 40 : 30),
      });
      if (!changed) expect(activity.snapshot()).toEqual(before);
    });

    it('чужой ответ тоже не проходит, а его «сделал» раньше просьбы — старый', () => {
      const activity = gone();
      const answered = foreign(40, { answer: FINE });
      expect(mark(activity, answered, AUTHOR).changed).toBe(false);
      const asked = openedActivity();
      mark(asked, foreign(10), AUTHOR);
      mark(asked, marking('again', 20), AUTHOR);
      expectOk(absent(asked));
      expect(mark(asked, foreign(19), VERA).changed).toBe(false);
      expect(mark(asked, foreign(20), VERA).changed).toBe(true);
    });

    it('сам отметил «сделал» — снова сказать нельзя, пока не отметит другой', () => {
      const activity = gone();
      mark(activity, foreign(40), VERA);
      expectErr(absent(activity, VERA, 50), 'ACTIVITY_NOT_MARKED');
      mark(activity, foreign(60, { answer: FIX }), VERA);
      mark(activity, foreign(70, { answer: FINE }), AUTHOR);
      expect(expectOk(absent(activity, VERA, 80))).toBe(true);
      const states = personOf(activity)?.marks.map(({ state }) => state);
      expect(states).toEqual(['done', 'absent', 'done', 'done', 'absent']);
    });
  });
});

describe('close', () => {
  it('верен первый исход', () => {
    const activity = openedActivity();
    const first = { outcome: 'failed', reason: 'Не пришли' } as const;
    const closing = { at: after(1), by: AUTHOR };
    expect(expectOk(activity.close(first, closing))).toBe(true);
    const second = activity.close({ outcome: 'done' }, { at: after(2) });
    expect(expectOk(second)).toBe(false);
    expect(activity.closed).toEqual({ ...first, ...closing });
  });

  it('закрыло приложение без причины — ни by, ни reason', () => {
    const activity = openedActivity();
    expectOk(activity.close({ outcome: 'done' }, { at: after(1) }));
    expect(activity.closed).toEqual({ outcome: 'done', at: after(1) });
  });

  it('кончено — ни людей, ни отметок; прежнее читается', () => {
    const activity = marked(...PATHS.done);
    const { people: before } = activity;
    const closed = { outcome: 'cancelled', at: after(50) } as const;
    expectOk(activity.close(closed, { at: closed.at }));
    const invited = activity.invite([], { at: NOW });
    // Раньше прочих отказов: и без роли, и когда менять нечего.
    const stranger = marking('taken', 1, { personId: ALIEN });
    const known = marking('done', 60, { answer: FINE });
    for (const res of [
      invited,
      activity.mark(stranger, { at: NOW }),
      activity.mark(known, { at: NOW }),
    ]) {
      expect(expectErr(res, 'ACTIVITY_CLOSED').payload).toEqual(closed);
    }
    expect(activity.people).toEqual(before as never);
  });
});

describe('edit', () => {
  const { title, text, dueAt } = activityInput;
  const before = { title, text, dueAt };
  const edit = (activity: ActivityAr, said: Editing, minutes = 5) =>
    expectOk(activity.edit(said, { at: after(minutes), by: AUTHOR }));

  it.each<[string, Editing, object]>([
    ['название', { title: 'Новое' }, { ...before, title: 'Новое' }],
    ['описание', { text: 'Иначе' }, { ...before, text: 'Иначе' }],
    ['день', { dueAt: after(9) }, { ...before, dueAt: after(9) }],
    ['описание сняли', { text: null }, { title, dueAt }],
    ['день сняли', { dueAt: null }, { title, text }],
    [
      'всё сразу',
      { title: 'Новое', text: null, dueAt: after(9) },
      { title: 'Новое', dueAt: after(9) },
    ],
  ])('%s: прочее прежнее, а как было — в previous', (_name, said, now) => {
    const activity = openedActivity();
    const { title: _, text: __, dueAt: ___, ...rest } = activity.details();
    expect(edit(activity, said)).toBe(true);
    const got = activity.details();
    expect(got).toEqual({
      ...{ ...rest, ...now },
      previous: [{ ...before, until: after(5), by: AUTHOR }],
    } as never);
    // Снятого поля нет вовсе, а не «есть и пусто»: так оно и ляжет в базу.
    const kept = activity.snapshot() as object;
    for (const field of ['text', 'dueAt']) {
      expect(field in kept).toBe(field in now);
    }
  });

  it('правки копятся по порядку; пустого в прежнем нет', () => {
    const activity = openedActivity();
    edit(activity, { text: null, dueAt: null }, 1);
    expectOk(activity.edit({ title: 'Второе' }, { at: after(2) }));
    edit(activity, { text: 'Снова' }, 3);
    const [, second, third] = activity.details().previous ?? [];
    expect(second).toStrictEqual({ title, until: after(2) } as never);
    expect(third).toStrictEqual({
      ...{ title: 'Второе', until: after(3), by: AUTHOR },
    } as never);
  });

  it.each<[string, Editing]>([
    ['ничего', {}],
    ['то же, что есть', before],
    ['часть того же', { text }],
  ])('названо %s — запись не меняется', (_name, said) => {
    const activity = openedActivity();
    const kept = activity.snapshot();
    expect(edit(activity, said)).toBe(false);
    expect(activity.snapshot()).toEqual(kept);
    expect('previous' in activity.snapshot()).toBe(false);
  });

  it('снимают то, чего нет, — запись не меняется', () => {
    const activity = openedActivity({ text: undefined, dueAt: undefined });
    expect(edit(activity, { text: null, dueAt: null })).toBe(false);
    expect(activity.details().previous).toBeUndefined();
  });

  it('кончено — отказ, и когда менять нечего', () => {
    const activity = openedActivity();
    const closed = { outcome: 'done', at: after(1) } as const;
    expectOk(activity.close(closed, { at: closed.at }));
    for (const said of [{ title: 'Новое' }, before, {}]) {
      const res = activity.edit(said, { at: after(2) });
      expect(expectErr(res, 'ACTIVITY_CLOSED').payload).toEqual(closed);
    }
    expect(activity.details()).toMatchObject(before as never);
  });

  it('люди и отметки правкой не тронуты', () => {
    const activity = marked(...PATHS.done);
    const { people: kept } = activity;
    expect(edit(activity, { title: 'Новое' })).toBe(true);
    expect(activity.people).toEqual(kept as never);
  });
});

it('снимок восстанавливается целиком', () => {
  const activity = marked(...PATHS.again);
  expectOk(activity.edit({ text: null }, { at: NOW, by: AUTHOR }));
  const same = ActivityAr.restore(activity.snapshot() as never);
  expect(same.details()).toEqual(activity.details());
});
