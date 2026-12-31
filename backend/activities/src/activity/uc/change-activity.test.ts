import { beforeEach, describe, expect, it } from 'bun:test';
import type { Caller, Identified, Result } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  ACTIVITY,
  ActivitiesStand,
  ALIEN,
  ALONE,
  AUTHOR,
  as,
  behind,
  FINE,
  FIX,
  GROUP,
  GUEST,
  MARK,
  type MarkInput,
  openInput,
  PEER,
  SCHOOL,
  T0,
  T1,
  T2,
  taken,
  VERA,
} from '../../activities.fixture';

let stand: ActivitiesStand;
beforeEach(async () => {
  stand = new ActivitiesStand();
  expectOk(await stand.open());
  stand.ctx.setNow(T1);
});

const newcomer = [{ personId: ALIEN, as: PEER }];
/** Строка длиннее предела. */
const LONG = 'я'.repeat(501);
type Coded = { readonly code: string };
type By = Caller<Identified>;
/** Каждая команда, которая меняет начатое. */
const COMMANDS = [
  [
    'inviteToActivity',
    (by?: By, app?: string | null) => stand.invite(newcomer, by, app),
  ],
  [
    'markActivity',
    (by?: By, app?: string | null) => stand.mark(taken, by, app),
  ],
  [
    'editActivity',
    (by?: By, app?: string | null) => stand.edit({ title: 'Новое' }, by, app),
  ],
  ['closeActivity', (by?: By, app?: string | null) => stand.close({}, by, app)],
] as const;

describe.each(COMMANDS)('%s: чья она', (_name, command) => {
  const send = async (by?: By, app?: string | null) =>
    (await command(by, app)) as Result<unknown, Coded>;

  it('другое приложение, cli и без подписи — ACCESS_DENIED', async () => {
    const before = await stand.stored();
    for (const app of ['u7-dev', 'cli', null]) {
      expectErr(await send(ALONE, app), 'ACCESS_DENIED');
    }
    expect(await stand.stored()).toEqual(before);
  });

  it('человек напрямую и гость — UNAUTHORIZED', async () => {
    const before = await stand.stored();
    for (const caller of [as(AUTHOR), GUEST]) {
      expectErr(await send(caller), 'UNAUTHORIZED');
    }
    expect(await stand.stored()).toEqual(before);
  });

  it('полис закрыт и уже у другого — меняет заведшее, а новый хозяин нет', async () => {
    stand.closedPolises.add(GROUP);
    stand.owners.set(GROUP, 'u7-dev');
    const asked = stand.asked;
    expectErr(await send(ALONE, 'u7-dev'), 'ACCESS_DENIED');
    expectOk(await send());
    expect(stand.asked).toBe(asked);
  });
});

it('мероприятия нет — ACTIVITY_NOT_FOUND с его id, раньше прав', async () => {
  const activityId = testUuid('no');
  const all: Result<unknown, Coded>[] = [
    await stand.invite(newcomer, ALONE, 'u7-dev', { activityId }),
    await stand.mark({ ...taken, activityId }, ALONE, 'u7-dev'),
    await stand.close({ activityId }, ALONE, 'u7-dev'),
    await stand.edit({ activityId }, ALONE, 'u7-dev'),
    await stand.get(GUEST, activityId),
  ];
  for (const res of all) {
    expect(expectErr(res, 'ACTIVITY_NOT_FOUND')).toMatchObject({
      payload: { activityId },
    });
  }
});

describe('InviteToActivityUc', () => {
  it('возвращает, кого добавил; повтор — пусто', async () => {
    const people = [{ personId: VERA, as: PEER }, ...newcomer];
    const first = await stand.invite(people, behind(MARK));
    expect(expectOk(first)).toEqual({ invited: [ALIEN] });
    const { version } = (await stand.stored()) ?? {};
    expect(expectOk(await stand.invite(people))).toEqual({ invited: [] });
    expect((await stand.stored())?.version).toBe(version);
    expect(expectOk(await stand.get()).people.at(-1)).toMatchObject({
      ...{ personId: ALIEN, invitedAt: T1, invitedBy: MARK },
    });
  });

  it('пустой список безвреден, человек дважды — INPUT_VALIDATION', async () => {
    expect(expectOk(await stand.invite([]))).toEqual({ invited: [] });
    const twice = [...newcomer, ...newcomer];
    expectErr(await stand.invite(twice), 'INPUT_VALIDATION');
  });

  const hundred = (n: number) =>
    Array.from({ length: 100 }, (_, i) => ({
      ...{ personId: testUuid(`p-${n}-${i}`), as: PEER },
    }));

  it.each([
    ['101 человек', [...hundred(1), ...newcomer], {}],
    [
      'код роли длиннее 500',
      [{ personId: ALIEN, as: { ...PEER, code: LONG } }],
      {},
    ],
    ['незнакомое поле', newcomer, { polisId: GROUP }],
  ])(
    '%s — INPUT_VALIDATION, не добавлен никто',
    async (_name, people, more) => {
      const res = await stand.invite(people, ALONE, SCHOOL, more);
      expectErr(res, 'INPUT_VALIDATION');
      expect((await stand.stored())?.people).toHaveLength(2);
    },
  );

  it('больше 500 — ACTIVITY_TOO_MANY, не добавлен никто', async () => {
    for (const n of [1, 2, 3, 4]) expectOk(await stand.invite(hundred(n)));
    expectErr(await stand.invite(hundred(5)), 'ACTIVITY_TOO_MANY');
    expect((await stand.stored())?.people).toHaveLength(402);
    expectOk(await stand.invite(hundred(5).slice(0, 98)));
    const extra = { personId: ALIEN, as: PEER };
    expectErr(await stand.mark({ ...taken, ...extra }), 'ACTIVITY_TOO_MANY');
    // Роль не названа — отказ о ней и в полном списке.
    const nameless = await stand.mark({ ...taken, personId: ALIEN });
    expectErr(nameless, 'ACTIVITY_ROLE_NEEDED');
    // Кто в списке, отмечается и в полном.
    expectOk(await stand.mark());
  });
});

describe('MarkActivityUc', () => {
  const done: MarkInput = { ...taken, state: 'done', answer: FIX, at: T1 };

  it('by — человек за вызовом, а нет его — приложение; повтор не пишет', async () => {
    expect(expectOk(await stand.mark(taken, behind(VERA)))).toEqual({
      ...{ changed: true, state: 'taken', since: T1 },
    });
    stand.ctx.setNow(T2);
    const before = await stand.stored();
    expect(expectOk(await stand.mark())).toEqual({
      ...{ changed: false, state: 'taken', since: T1 },
    });
    expect(await stand.stored()).toEqual(before);
    expectOk(await stand.mark({ ...done, at: T2 }));
    const [vera] = expectOk(await stand.get()).people;
    expect(vera).toMatchObject({ state: 'done', since: T2, answer: FIX });
    expect(vera?.marks).toEqual([
      { state: 'taken', at: T1, by: VERA },
      { state: 'done', at: T2, answer: FIX },
    ]);
  });

  it('просят снова и другой ответ: прежние отметки видны', async () => {
    expectOk(await stand.mark(done));
    stand.ctx.setNow(T2);
    expectOk(await stand.mark({ ...taken, state: 'again' }, behind(AUTHOR)));
    const res = await stand.mark({ ...done, answer: FINE, at: T2 });
    expect(expectOk(res)).toMatchObject({ changed: true, answer: FINE });
    const [vera] = expectOk(await stand.get()).people;
    expect(vera?.marks.map(({ state, answer }) => [state, answer])).toEqual([
      ['done', FIX],
      ['again', undefined],
      ['done', FINE],
    ] as never);
  });

  it('незваный: без роли — ACTIVITY_ROLE_NEEDED, с ролью — в списке', async () => {
    const stranger = { ...done, personId: ALIEN };
    const { payload } = expectErr(
      await stand.mark(stranger),
      'ACTIVITY_ROLE_NEEDED',
    );
    expect(payload).toEqual({ personId: ALIEN });
    const again = { ...taken, personId: ALIEN, state: 'again' as const };
    expect(expectOk(await stand.mark(again))).toEqual({ changed: false });
    expectOk(await stand.mark({ ...stranger, as: PEER }));
    const added = expectOk(await stand.get()).people.at(-1);
    expect(added).toMatchObject({ personId: ALIEN, as: PEER, state: 'done' });
    expect(added).not.toHaveProperty('invitedAt');
  });

  it.each([
    ['ответ с taken', { ...taken, answer: FINE }],
    ['ответ с again', { ...taken, state: 'again', answer: FINE }],
    ['ответ с declined', { ...taken, state: 'declined', answer: FINE }],
    ['absent', { ...taken, state: 'absent' }],
    ['invited', { ...taken, state: 'invited' }],
    ['подпись ответа пуста', { ...done, answer: { code: 'fix', label: '' } }],
    ['код ответа длиннее 500', { ...done, answer: { ...FIX, code: LONG } }],
    [
      'подпись ответа длиннее 500',
      { ...done, answer: { ...FIX, label: LONG } },
    ],
    ['код роли длиннее 500', { ...taken, as: { ...PEER, code: LONG } }],
    ['подпись роли длиннее 500', { ...taken, as: { ...PEER, label: LONG } }],
    ['незнакомое поле', { ...taken, polisId: GROUP }],
  ])('%s — INPUT_VALIDATION', async (_name, input) => {
    expectErr(await stand.mark(input as MarkInput), 'INPUT_VALIDATION');
  });
});

describe('EditActivityUc', () => {
  const { title, text, dueAt } = openInput;

  it('прежнее видно всем, by — человек за вызовом, а нет его — приложение', async () => {
    const said = { title: 'Посмотри оплату', dueAt: null };
    const first = await stand.edit(said, behind(MARK));
    expect(expectOk(first)).toEqual({ changed: true });
    stand.ctx.setNow(T2);
    expect(expectOk(await stand.edit({ text: null }))).toEqual({
      changed: true,
    });
    const got = expectOk(await stand.get());
    expect(got.title).toBe('Посмотри оплату');
    expect(got.text).toBeUndefined();
    expect(got.dueAt).toBeUndefined();
    expect(got.previous).toEqual([
      { title, text, dueAt, until: T1, by: MARK },
      { title: 'Посмотри оплату', text, until: T2 },
    ] as never);
  });

  it('повтор и пустая правка не пишут', async () => {
    const said = { title: 'Посмотри оплату', text: null };
    expectOk(await stand.edit(said));
    const before = await stand.stored();
    stand.ctx.setNow(T2);
    for (const again of [said, {}]) {
      expect(expectOk(await stand.edit(again))).toEqual({ changed: false });
    }
    expect(await stand.stored()).toEqual(before);
  });

  it('кончено — ACTIVITY_CLOSED, и когда менять нечего', async () => {
    expectOk(await stand.close());
    for (const said of [{ title: 'Иначе' }, {}]) {
      expect(
        expectErr(await stand.edit(said), 'ACTIVITY_CLOSED').payload,
      ).toEqual({ outcome: 'done', at: T1 });
    }
  });

  it('название в 500 знаков и описание в 4000 — принимаются', async () => {
    const said = { title: 'я'.repeat(500), text: 'я'.repeat(4000) };
    expectOk(await stand.edit(said));
    expect(expectOk(await stand.get())).toMatchObject(said);
  });

  it.each([
    ['название снимают', { title: null }],
    ['название пусто', { title: ' ' }],
    ['название длиннее 500', { title: LONG }],
    ['описание пусто', { text: '' }],
    ['описание длиннее 4000', { text: 'я'.repeat(4001) }],
    ['день — не время', { dueAt: 'завтра' }],
    ['незнакомое поле', { title: 'Новое', link: 'https://a.b' }],
  ])('%s — INPUT_VALIDATION, не изменилось', async (_name, said) => {
    const before = await stand.stored();
    expectErr(await stand.edit(said as never), 'INPUT_VALIDATION');
    expect(await stand.stored()).toEqual(before);
  });
});

describe('CloseActivityUc', () => {
  it('верен первый исход; дальше людей и отметок не принимают', async () => {
    const ended = { outcome: 'cancelled', reason: 'Шаг снят' } as const;
    const first = await stand.close(ended, behind(AUTHOR));
    expect(expectOk(first)).toEqual({ closed: true });
    stand.ctx.setNow(T2);
    expect(expectOk(await stand.close())).toEqual({ closed: false });
    for (const res of [await stand.invite(newcomer), await stand.mark()]) {
      expect(expectErr(res, 'ACTIVITY_CLOSED').payload).toEqual({
        ...{ outcome: 'cancelled', at: T1 },
      });
    }
    expect(expectOk(await stand.get())).toMatchObject({
      ...{ openedAt: T0, closed: { ...ended, at: T1, by: AUTHOR } },
    });
  });
});

it('причина с переносом строки принимается и читается так же', async () => {
  const reason = 'Шаг снят.\nЗаведём новый';
  expectOk(await stand.close({ reason }));
  expect(expectOk(await stand.get()).closed?.reason).toBe(reason);
});

it.each([
  ['причина длиннее 4000', { reason: 'я'.repeat(4001) }],
  ['исход не из трёх', { outcome: 'paused' }],
  ['незнакомое поле', { polisId: GROUP }],
])('closeActivity: %s — INPUT_VALIDATION, не кончено', async (_name, said) => {
  expectErr(await stand.close(said as never), 'INPUT_VALIDATION');
  expect((await stand.stored())?.closed).toBeUndefined();
});

it('getActivity отвечает всем одинаково', async () => {
  const seen = [GUEST, as(ALIEN), as(VERA), ALONE].map((caller) =>
    stand.get(caller, ACTIVITY),
  );
  const [first, ...rest] = (await Promise.all(seen)).map(expectOk);
  for (const each of rest) expect(each).toEqual(first as never);
});
