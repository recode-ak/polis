import { describe, expect, it } from 'bun:test';
import type { DomainError, Result } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { said } from './polis.ar.fixture';
import { PolisClosing } from './polis-closing';

// День события рядом с днём записи: перенесённое и опоздавшее.

const LEADER = testUuid('nurbolat');
const ERMEK = testUuid('ermek');
const APP = { app: 'open-school' } as const;
const T0 = Date.UTC(2027, 0, 10, 12);
const T1 = Date.UTC(2027, 1, 4, 12);
const T2 = Date.UTC(2027, 2, 1, 12);
const [P1, P2] = [testUuid('p1'), testUuid('p2')];
const basis = '30 дней без занятий';

/** Опоздавшее и перенесённое. */
const late = (day: string) => ({ day });
const moved = (day: string) => ({ day, approximate: true, imported: true });

const create = (happened?: { day: string; imported: true }) => {
  const polis = expectOk(
    PolisAr.create(
      {
        ...{ uuid: testUuid('polis'), name: 'Весна', leaderId: LEADER },
        ...{ basis: 'учим', organizerIds: [testUuid('inna')], happened },
      },
      LEADER,
      T0,
    ),
  );
  return polis;
};

/** Поток, где Ермек участник с названного дня. */
const withErmek = (happened?: { day: string }, at = T0) => {
  const polis = create();
  const add = { personId: ERMEK, periodId: P1, basis: 'оплатил', happened };
  expectOk(polis.addParticipant(add, LEADER, at));
  polis.pullEvents();
  return polis;
};

const periods = (polis: PolisAr) => polis.participants()[0]?.periods;

const refuses = (
  polis: PolisAr,
  act: () => Result<unknown, DomainError>,
  notBefore: string,
) => {
  const before = polis.snapshot();
  expect(act()).toMatchObject({
    error: { code: 'POLIS_PERIOD_DAY_EARLY', payload: { notBefore } },
  });
  expect(polis.snapshot()).toEqual(before);
  expect(said(polis)).toEqual([]);
};

describe('PolisAr: день события', () => {
  it('перенесённые приход, конец и итог: приложение без причины, оба дня — в полисе и в записи', () => {
    const polis = create();
    polis.pullEvents();
    const [came, gone] = [moved('2025-03-01'), moved('2025-05-14')];
    const about = { personId: ERMEK };

    expectOk(
      polis.addParticipant({ ...about, periodId: P1, happened: came }, APP, T0),
    );
    expectOk(polis.endParticipation({ ...about, happened: gone }, APP, T0));
    const outcome = { ...about, outcome: 'Не закончил', happened: gone };
    expectOk(polis.setOutcome(outcome, APP, T0));

    expect(polis.participants()).toEqual([
      {
        personId: ERMEK,
        periods: [
          {
            periodId: P1,
            came: { at: T0, how: 'added', happened: came },
            gone: { at: T0, how: 'ended', happened: gone },
          },
        ],
        outcome: { text: 'Не закончил', at: T0, ...APP, happened: gone },
      },
    ]);
    expect(said(polis)).toEqual([
      expect.objectContaining({ kind: 'participantAdded', happened: came }),
      expect.objectContaining({ kind: 'participationEnded', happened: gone }),
      expect.objectContaining({ kind: 'outcomeSet', happened: gone }),
    ]);
  });

  it('опоздавшие вступление и уход: день без «перенесено»', () => {
    const polis = create();
    expectOk(polis.openEnrollment(LEADER, T0));
    polis.pullEvents();
    expectOk(polis.join(P1, ERMEK, T1, late('2027-02-01')));
    const leave = { basis, happened: late('2027-02-03') };
    expectOk(polis.leaveParticipation(leave, ERMEK, T1));

    expect(periods(polis)).toEqual([
      {
        periodId: P1,
        came: { at: T1, how: 'joined', happened: late('2027-02-01') },
        gone: { at: T1, how: 'left', basis, happened: late('2027-02-03') },
      },
    ]);
    expect(said(polis)).toMatchObject([
      { kind: 'participantJoined', happened: late('2027-02-01') },
      { kind: 'participantLeft', happened: late('2027-02-03') },
    ]);
  });

  it('дня не назвали — поля нет ни в полисе, ни в записи', () => {
    const polis = create();
    const add = { personId: ERMEK, periodId: P1 };
    expectOk(polis.addParticipant(add, LEADER, T0));
    expectOk(polis.setOutcome({ ...add, outcome: 'Да' }, LEADER, T0));
    expectOk(polis.leaveParticipation({}, ERMEK, T1));
    const seen = [said(polis), polis.participants(), polis.details()];
    expect(JSON.stringify(seen)).not.toContain('happened');
  });

  it('без причины приложению — отказ и у опоздавшего', () => {
    const polis = withErmek();
    const said = { personId: ERMEK, happened: late('2027-01-20') };
    const outcome = { ...said, outcome: 'Нет' };
    const add = { ...said, personId: testUuid('saule'), periodId: P2 };
    for (const happened of [
      undefined,
      late('2027-01-20'),
      { day: '2027-01-20', imported: false },
    ]) {
      const acts: (() => Result<unknown, DomainError>)[] = [
        () => polis.addParticipant({ ...add, happened }, APP, T1),
        () => polis.setOutcome({ ...outcome, happened }, APP, T1),
      ];
      for (const act of acts) expectErr(act(), 'POLIS_BASIS_REQUIRED');
    }
  });

  it('заведение: день — у первой записи и в полисе; у приёма организатора его нет', () => {
    const happened = { day: '2025-03-01', imported: true } as const;
    const polis = create(happened);
    expect(polis.details()).toMatchObject({ since: T0, happened });
    const [registered, ...rest] = said(polis);
    expect(registered).toMatchObject({ kind: 'registered', at: T0, happened });
    expect(rest).toHaveLength(2);
    expect(JSON.stringify(rest)).not.toContain('happened');
  });

  it('закрытие: день — в полисе и записи; люди перешли как обычно, у перехода его нет', () => {
    const parent = create();
    const team = expectOk(
      PolisAr.create(
        {
          ...{ uuid: testUuid('team'), name: 'Поток', basis: 'учим' },
          ...{ leaderId: ERMEK },
        },
        ERMEK,
        T0,
      ),
    );
    parent.pullEvents();
    team.pullEvents();
    const happened = moved('2025-05-14');

    const { moved: people } = expectOk(
      new PolisClosing(team, parent).run('выполнен', LEADER, T1, happened),
    );

    expect(people).toEqual([{ personId: ERMEK, voice: true }]);
    const closed = { at: T1, basis: 'выполнен', happened };
    expect(team.details().closed).toEqual(closed);
    expect(team.summary().closed).toEqual(closed);
    expect(said(team)).toMatchObject([{ kind: 'closed', happened }]);
    const [entry] = said(parent);
    expect(entry).toMatchObject({ kind: 'moved', at: T1 });
    expect(entry).not.toHaveProperty('happened');

    const again = moved('2025-06-01');
    expectOk(new PolisClosing(team, parent).run('иначе', LEADER, T2, again));
    expect(team.details().closed).toEqual(closed);
  });
});

describe('PolisAr: периоды не пересекаются', () => {
  it('конец раньше начала — отказ; в тот же день — можно', () => {
    const polis = withErmek(late('2027-01-15'), T1);
    const end = (day: string) => () =>
      polis.endParticipation(
        { personId: ERMEK, basis, happened: late(day) },
        LEADER,
        T1,
      );
    refuses(polis, end('2027-01-14'), '2027-01-15');
    const leave = { happened: late('2027-01-14') };
    refuses(
      polis,
      () => polis.leaveParticipation(leave, ERMEK, T1),
      '2027-01-15',
    );
    expectOk(end('2027-01-15')());
  });

  it('начало без дня: граница — день записи', () => {
    const polis = withErmek(undefined, T0);
    const leave = (day: string) => () =>
      polis.leaveParticipation({ happened: late(day) }, ERMEK, T1);
    refuses(polis, leave('2027-01-09'), '2027-01-10');
    expectOk(leave('2027-01-10')());
  });

  /** Чем кончился прошлый период и какой день — граница. */
  const ENDS: Readonly<Record<string, [(polis: PolisAr) => void, string]>> = {
    'уход с днём': [
      (p) => {
        const leave = { happened: late('2027-01-20') };
        expectOk(p.leaveParticipation(leave, ERMEK, T1));
      },
      '2027-01-20',
    ],
    'уход без дня': [
      (p) => void expectOk(p.leaveParticipation({}, ERMEK, T1)),
      '2027-02-04',
    ],
    'приём и исключение': [
      (p) => {
        const about = { personId: ERMEK, basis };
        expectOk(p.accept({ ...about, voice: false }, LEADER, T1));
        expectOk(p.exclude(about, LEADER, T1));
      },
      '2027-02-04',
    ],
    'вход из родителя и выход': [
      (p) => {
        const from = { polisId: testUuid('parent'), name: 'Школа' };
        expectOk(p.enter({ from, basis }, ERMEK, T1));
        expectOk(p.leave(undefined, ERMEK, T1));
      },
      '2027-02-04',
    ],
    'переход из закрытого полиса и выход': [
      (p) => {
        const people = [{ personId: ERMEK, voice: false }];
        const from = { polisId: testUuid('inner'), name: 'Поток' };
        expectOk(p.take({ people, from, basis }, LEADER, T1));
        expectOk(p.leave(undefined, ERMEK, T1));
      },
      '2027-02-04',
    ],
  };

  it.each(Object.entries(ENDS))(
    'новый период раньше конца прошлого — отказ, в тот же день — можно: %s',
    (_, [end, notBefore]) => {
      const polis = withErmek();
      expectOk(polis.openEnrollment(LEADER, T0));
      end(polis);
      polis.pullEvents();
      const early = late('2027-01-19');
      const add = { personId: ERMEK, periodId: P2 };
      refuses(
        polis,
        () => polis.addParticipant({ ...add, happened: early }, LEADER, T2),
        notBefore,
      );
      refuses(polis, () => polis.join(P2, ERMEK, T2, early), notBefore);
      expectOk(polis.join(P2, ERMEK, T2, late(notBefore)));
      expect(periods(polis)).toHaveLength(2);
    },
  );

  it('живую перемену по дням не отвергают, даже после дня из будущего', () => {
    const polis = withErmek(late('2027-06-01'));
    expectOk(polis.leaveParticipation({}, ERMEK, T1));
    const back = { personId: ERMEK, periodId: P2 };
    expectOk(polis.addParticipant(back, LEADER, T1));
    expect(periods(polis)).toHaveLength(2);
  });

  it('чужие периоды не в счёт', () => {
    const polis = withErmek(late('2027-01-15'));
    const other = { personId: testUuid('saule'), periodId: P2 };
    const happened = late('2026-12-01');
    expectOk(polis.addParticipant({ ...other, happened }, LEADER, T1));
  });

  it('опоздавший уход называет прежний период: нынешний цел, повтор слышит «закончен»', () => {
    const polis = withErmek();
    const leave = { periodId: P1, happened: late('2027-01-20') };
    expectOk(polis.leaveParticipation(leave, ERMEK, T1));
    const back = { personId: ERMEK, periodId: P2 };
    expectOk(polis.addParticipant(back, LEADER, T1));
    const again = polis.leaveParticipation(leave, ERMEK, T2);
    expectErr(again, 'POLIS_PERIOD_ENDED');
    expect(periods(polis)?.[1]).not.toHaveProperty('gone');
  });
});

describe('PolisAr: повтор прекращения в закрытом полисе', () => {
  it('период закончен — «закончен», а не «полис закрыт»; идущий — «закрыт»', () => {
    const polis = withErmek();
    const other = { personId: testUuid('saule'), periodId: P2 };
    expectOk(polis.addParticipant(other, LEADER, T0));
    const end = { personId: ERMEK, basis };
    expectOk(polis.endParticipation(end, LEADER, T0));
    expectOk(polis.close('выполнен', LEADER, T1));

    const again = (input: object) =>
      polis.endParticipation({ ...end, ...input }, LEADER, T2);
    expectErr(again({ periodId: P1 }), 'POLIS_PERIOD_ENDED');
    expectErr(again({}), 'POLIS_NOT_PARTICIPANT');
    expectErr(again(other), 'POLIS_CLOSED');
    // День не в счёт, пока полис закрыт.
    const early = { ...other, happened: late('2020-01-01') };
    expectErr(again(early), 'POLIS_CLOSED');
  });
});
