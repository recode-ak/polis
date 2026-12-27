import { beforeEach, describe, expect, it } from 'bun:test';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import {
  type Caller,
  CoreErrors,
  GuestCaller,
  type Identified,
  ok,
  SystemCaller,
} from 'dmg-core';
import { expectErr, expectOk, testTrace, testUuid } from 'dmg-core/testing';
import { createPolisModule } from '../../polis.module';
import {
  as,
  BASIS_MISSING,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  PolisUcStand,
  REJECTED_DECISIONS,
  T0,
  T1,
  VERA,
} from './polis-uc.fixture';

// Участники и набор: что операция берёт из входа, кого пускает и что пишет.
// Сами правила — `polis.ar.participants.test.ts`, права организатора —
// `organizers.test.ts`.

const [P1, P2] = [testUuid('p1'), testUuid('p2')];

let stand: PolisUcStand;
beforeEach(() => {
  stand = new PolisUcStand();
});

const dispatch = (
  uc: string,
  input: object,
  caller: Caller<Identified> = as(LEADER),
) =>
  createPolisModule(stand.deps).dispatch(
    { uc, input } as never,
    caller,
    testTrace(),
  );
/** Операция о полисе стенда. */
const send = (uc: string, input: object, caller?: Caller<Identified>) =>
  dispatch(uc, { polisId: POLIS, ...input }, caller);

/** Набор открыт, Вера — участница со дня T0. Записи 1–3. */
const seedVera = () => {
  const polis = stand.seed();
  expectOk(polis.openEnrollment(LEADER, T0));
  const vera = { personId: VERA, periodId: P1, basis: 'оплатила' };
  expectOk(polis.addParticipant(vera, LEADER, T0));
  stand.repo.seed(polis.snapshot());
};
const written = () => stand.ctx.published.map((event) => event.payload);

/** Верный вход каждой команды; полис — со стенда `seedVera`. */
const VALID = {
  openEnrollment: {},
  closeEnrollment: {},
  joinPolis: { periodId: P2 },
  addParticipant: { personId: VERA, periodId: P2 },
  endParticipation: { personId: VERA, basis: 'срок' },
  leaveParticipation: {},
  setOutcome: { personId: VERA, outcome: 'Пройден' },
} as const;
const COMMANDS: [string, object][] = Object.entries(VALID);

describe('команды участников', () => {
  it('набор: открыт и закрыт — запись, автор — вызывающий, день — часы', async () => {
    stand.seed();
    expect(expectOk(await send('openEnrollment', {}))).toEqual({});
    expect(expectOk(await send('closeEnrollment', {}))).toEqual({});
    expect(stand.ctx.published).toMatchObject([
      {
        name: 'polis.polis.enrollmentOpened',
        payload: { no: 2, at: T1, by: LEADER },
      },
      { name: 'polis.polis.enrollmentClosed', payload: { no: 3 } },
    ]);
  });

  it('вступил сам: id приложения — в записи и ответе; посторонний, а не член', async () => {
    seedVera();
    const res = await send('joinPolis', { periodId: P2 }, as(OLEG));
    expect(expectOk(res)).toEqual({ periodId: P2 });
    expect(written()).toMatchObject([
      { at: T1, by: OLEG, personId: OLEG, periodId: P2 },
    ]);
    expect(stand.repo.restoredOrThrow(POLIS).hasMember(OLEG)).toBe(false);
  });

  it('id не назван — его даёт polis, каждому свой', async () => {
    const polis = stand.seed();
    expectOk(polis.openEnrollment(LEADER, T0));
    stand.repo.seed(polis.snapshot());

    const joined = expectOk(await send('joinPolis', {}, as(OLEG)));
    const added = expectOk(await send('addParticipant', { personId: VERA }));

    const periods = stand.repo
      .restoredOrThrow(POLIS)
      .participants()
      .flatMap((one) => one.periods.map(({ periodId }) => ({ periodId })));
    expect(periods).toEqual([joined, added] as never);
    expect(new Set(periods.map(({ periodId }) => periodId)).size).toBe(2);
  });

  it('добавил организатор: кого, с каким id и почему — в записи', async () => {
    stand.seed();
    const vera = { personId: VERA, periodId: P2, basis: 'оплатила' };
    expect(expectOk(await send('addParticipant', vera))).toEqual({
      periodId: P2,
    });
    expect(written()).toMatchObject([{ at: T1, by: LEADER, ...vera }]);
  });

  it('прекратил, ушла, назвали итог: вход доходит до записи', async () => {
    seedVera();
    const outcome = { outcome: 'Пройден', basis: 'сдала' };
    expectOk(await send('setOutcome', { personId: VERA, ...outcome }));
    const end = { personId: VERA, periodId: P1, basis: 'срок' };
    expect(expectOk(await send('endParticipation', end))).toEqual({});
    expectOk(await send('addParticipant', { personId: VERA, periodId: P2 }));
    const leave = { periodId: P2, basis: 'переезд' };
    expect(expectOk(await send('leaveParticipation', leave, as(VERA)))).toEqual(
      {},
    );

    expect(written()).toMatchObject([
      { at: T1, by: LEADER, personId: VERA, ...outcome },
      { at: T1, by: LEADER, ...end },
      { by: LEADER, personId: VERA, periodId: P2 },
      { at: T1, by: VERA, personId: VERA, ...leave },
    ]);
  });

  it('id периода из входа сверяется: чужой и прежний — отказ', async () => {
    seedVera();
    const wrong = { personId: VERA, periodId: P2, basis: 'срок' };
    const ended = await send('endParticipation', wrong);
    expectErr(ended, 'POLIS_PERIOD_NOT_FOUND');
    const leave = { periodId: P2 };
    const left = await send('leaveParticipation', leave, as(VERA));
    expectErr(left, 'POLIS_PERIOD_NOT_FOUND');
    const taken = { personId: VERA, periodId: P1 };
    const added = await send('addParticipant', taken);
    expectErr(added, 'POLIS_PERIOD_ID_TAKEN');
    stand.expectNothingWritten();
  });

  it.each([
    ['openEnrollment', {}, LEADER, 'POLIS_ENROLLMENT_OPEN'],
    ['joinPolis', {}, VERA, 'POLIS_ALREADY_PARTICIPANT'],
    [
      'setOutcome',
      { personId: OLEG, outcome: 'Пройден' },
      LEADER,
      'POLIS_NOT_PARTICIPANT',
    ],
  ] as const)(
    '%s: отказ полиса доходит, ничего не записано',
    async (name, input, by, code) => {
      seedVera();
      expectErr(await send(name, input, as(by)), code);
      stand.expectNothingWritten();
    },
  );

  it('закрыть закрытый набор — отказ, ничего не записано', async () => {
    stand.seed();
    expectErr(await send('closeEnrollment', {}), 'POLIS_ENROLLMENT_CLOSED');
    stand.expectNothingWritten();
  });

  it('незнакомый сервису людей — отказ раньше занятого id, ничего не записано', async () => {
    seedVera();
    const marat = { personId: MARAT, periodId: P1 };
    const res = await send('addParticipant', marat);
    const { payload } = expectErr(res, 'POLIS_PERSON_UNKNOWN');
    expect(payload).toEqual({ personIds: [MARAT] });
    stand.silence();
    const silent = await send('addParticipant', marat);
    expectErr(silent, 'SERVICE_UNAVAILABLE');
    stand.expectNothingWritten();
  });

  it.each(COMMANDS)('%s: нет полиса — POLIS_NOT_FOUND', async (name, input) => {
    const polisId = testUuid('missing');
    const res = await send(name, { ...input, polisId });
    expectErr(res, 'POLIS_NOT_FOUND');
    stand.expectNothingWritten();
  });

  it.each(COMMANDS)(
    '%s: приложение без человека — ACCESS_DENIED',
    async (name, input) => {
      seedVera();
      const nobody = new SystemCaller({
        module: 'shop',
        kind: 'useCase',
        name: 'getLessons',
      });
      expectErr(await send(name, input, nobody), 'ACCESS_DENIED');
      stand.expectNothingWritten();
    },
  );

  it('за другого не вступить и не уйти — INPUT_VALIDATION', async () => {
    seedVera();
    const other = { personId: VERA };
    for (const name of ['joinPolis', 'leaveParticipation'] as const) {
      expectErr(await send(name, other, as(OLEG)), 'INPUT_VALIDATION');
    }
    stand.expectNothingWritten();
  });

  it('прекратить без причины, с плохой; пустой итог — INPUT_VALIDATION', async () => {
    seedVera();
    const issuesOf = (res: Awaited<ReturnType<typeof send>>) =>
      (expectErr(res, 'INPUT_VALIDATION') as { payload: { issues: unknown } })
        .payload.issues;
    const none = await send('endParticipation', { personId: VERA });
    expect(issuesOf(none)).toEqual([BASIS_MISSING]);
    for (const { extra, issue } of REJECTED_DECISIONS) {
      const end = await send('endParticipation', { personId: VERA, ...extra });
      expect(issuesOf(end)).toEqual([issue]);
    }
    const empty = await send('setOutcome', { personId: VERA, outcome: ' ' });
    expect(issuesOf(empty)).toEqual([
      { path: 'outcome', message: 'Нужен текст: пустое не подходит' },
    ]);
    stand.expectNothingWritten();
  });
});

describe('GetParticipantsUc', () => {
  it('гостю — все с именами: и ушедший, и автор итога; людей спрашивает один раз', async () => {
    const polis = stand.seed();
    const vera = { personId: VERA, periodId: P1, basis: 'оплатила' };
    expectOk(polis.addParticipant(vera, LEADER, T0));
    const oleg = { personId: OLEG, periodId: P2 };
    expectOk(polis.addParticipant(oleg, LEADER, T0));
    expectOk(polis.leaveParticipation({}, VERA, T1));
    const outcome = { personId: VERA, outcome: 'Пройден', basis: 'сдала' };
    expectOk(polis.setOutcome(outcome, MARAT, T1));
    const other = { personId: OLEG, outcome: 'Не пройден' };
    expectOk(polis.setOutcome(other, MARAT, T1));
    stand.repo.seed(polis.snapshot());
    const asked: (readonly string[])[] = [];
    stand.users.answer(GetUsersByIdsUcDef, ({ userIds }) => {
      asked.push(userIds);
      const rest = { telegramId: 1, nick: 'nick', createdAt: 0 };
      return ok({
        users: [
          { uuid: VERA, name: 'Вера', ...rest },
          { uuid: MARAT, name: 'Марат', ...rest },
        ],
        unavailable: [],
      });
    });

    const res = await send('getParticipants', {}, new GuestCaller());

    expect(expectOk(res)).toStrictEqual({
      participants: [
        {
          person: { personId: VERA, name: 'Вера' },
          periods: [
            {
              periodId: P1,
              came: { at: T0, how: 'added', basis: 'оплатила' },
              gone: { at: T1, how: 'left' },
            },
          ],
          outcome: {
            ...{ text: 'Пройден', at: T1 },
            by: { personId: MARAT, name: 'Марат' },
          },
        },
        {
          person: { personId: OLEG },
          periods: [{ periodId: P2, came: { at: T0, how: 'added' } }],
          outcome: {
            ...{ text: 'Не пройден', at: T1 },
            by: { personId: MARAT, name: 'Марат' },
          },
        },
      ],
    });
    expect(asked).toEqual([[VERA, MARAT, OLEG]]);
  });

  it('участников нет — пусто; нет полиса — POLIS_NOT_FOUND; сервис молчит — без имён', async () => {
    stand.seed();
    const none = expectOk(await send('getParticipants', {}));
    expect(none).toEqual({ participants: [] });
    const polisId = testUuid('missing');
    const missing = await send('getParticipants', { polisId });
    expectErr(missing, 'POLIS_NOT_FOUND');

    seedVera();
    stand.silence();
    expect(expectOk(await send('getParticipants', {}))).toMatchObject({
      participants: [{ person: { personId: VERA } }],
    });
    stand.users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVER_INTERNAL.err(),
    );
    expectErr(await send('getParticipants', {}), 'SERVER_INTERNAL');
  });
});

describe('чтения полиса', () => {
  it('открыт ли набор — в полисе и списке; участников среди членов нет', async () => {
    seedVera();
    stand.seed('gis', testUuid('gis'));
    const { members, enrollmentOpen } = expectOk(
      await send('getPolis', {}),
    ) as { members: object[]; enrollmentOpen?: boolean };
    expect(enrollmentOpen).toBe(true);
    expect(members).toHaveLength(1);
    const list = expectOk(await dispatch('listPolises', {}));
    expect(list).toMatchObject([
      { polisId: POLIS, enrollmentOpen: true, withVoice: 1, withoutVoice: 0 },
      { enrollmentOpen: undefined },
    ]);
  });

  it('приняли участницу: в записи — обычный приём', async () => {
    seedVera();
    const member = { personId: VERA, voice: false, basis: 'дизайн' };
    expectOk(await send('acceptMember', member));
    expect(written()).toMatchObject([{ no: 4, by: LEADER, ...member }]);
    expect(stand.repo.restoredOrThrow(POLIS).participants()).toMatchObject([
      { periods: [{ gone: { at: T1, how: 'accepted', basis: 'дизайн' } }] },
    ]);
  });
});
