import { describe, expect, it } from 'bun:test';
import type { DomainError, Result } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { said } from './polis.ar.fixture';

// Участники и набор. Члены — `polis.ar.test.ts`.

const LEADER = testUuid('nurbolat');
const INNA = testUuid('inna');
const AIDANA = testUuid('aidana');
const ERMEK = testUuid('ermek');
const T0 = Date.UTC(2027, 0, 10);
const T1 = Date.UTC(2027, 1, 3);
const T2 = Date.UTC(2027, 2, 1);
const T3 = Date.UTC(2027, 5, 12);
const [P1, P2, P3] = [testUuid('p1'), testUuid('p2'), testUuid('p3')];

/** Поток Нурболата, набор закрыт. Запись 1. */
const create = () => {
  const input = { uuid: testUuid('polis'), name: 'Весна', leaderId: LEADER };
  const polis = expectOk(PolisAr.create({ ...input, basis: 'учим' }, INNA, T0));
  polis.pullEvents();
  return polis;
};

const add = (personId: string, periodId: string, basis?: string) => ({
  ...{ personId, periodId, basis },
});

/** В нём Ермек со дня T0 и Айдана со дня T1. Записи 1–3. */
const withTwo = () => {
  const polis = create();
  expectOk(polis.addParticipant(add(ERMEK, P1), LEADER, T0));
  expectOk(polis.addParticipant(add(AIDANA, P2, 'оплатила'), LEADER, T1));
  polis.pullEvents();
  return polis;
};

/** Отказ ничего не меняет, номера записи не занимает. */
const refuses = (
  polis: PolisAr,
  act: () => Result<unknown, DomainError>,
  code: string,
) => {
  const before = polis.snapshot();
  const error = expectErr(act(), code);
  expect(polis.snapshot()).toEqual(before);
  expect(said(polis)).toEqual([]);
  return error;
};

const periodsOf = (polis: PolisAr, personId: string) =>
  polis.participants().find((one) => one.personId === personId)?.periods;

describe('PolisAr: набор', () => {
  it('открыли, закрыли, открыли снова — записи по порядку', () => {
    const polis = create();
    expect(polis.details().enrollmentOpen).toBeUndefined();

    expectOk(polis.openEnrollment(INNA, T1));
    expect(polis.details().enrollmentOpen).toBe(true);
    expect(polis.summary().enrollmentOpen).toBe(true);
    expect(said(polis)).toEqual([
      { kind: 'enrollmentOpened', no: 2, at: T1, by: INNA },
    ]);
    const again = () => polis.openEnrollment(LEADER, T2);
    refuses(polis, again, 'POLIS_ENROLLMENT_OPEN');
    expectOk(polis.closeEnrollment(LEADER, T2));
    expect(polis.details().enrollmentOpen).toBeUndefined();
    expectOk(polis.openEnrollment(LEADER, T3));

    expect(said(polis)).toEqual([
      { kind: 'enrollmentClosed', no: 3, at: T2, by: LEADER },
      { kind: 'enrollmentOpened', no: 4, at: T3, by: LEADER },
    ]);
  });

  it('закрытый не закрыть; прежний полис — с закрытым набором', () => {
    const polis = create();
    const close = () => polis.closeEnrollment(LEADER, T1);
    refuses(polis, close, 'POLIS_ENROLLMENT_CLOSED');
  });
});

describe('PolisAr.join', () => {
  it('набор открыт — участник со дня записи; ни члена, ни прав', () => {
    const polis = create();
    expectOk(polis.openEnrollment(LEADER, T0));
    polis.pullEvents();

    expectOk(polis.join(P1, AIDANA, T1));

    expect(polis.participants()).toEqual([
      {
        personId: AIDANA,
        periods: [{ periodId: P1, came: { at: T1, how: 'joined' } }],
      },
    ]);
    expect(said(polis)).toEqual([
      {
        ...{ kind: 'participantJoined', no: 3, at: T1, by: AIDANA },
        ...{ personId: AIDANA, periodId: P1 },
      },
    ]);
    expect(polis.hasMember(AIDANA)).toBe(false);
    expect(polis.isOrganizedBy(AIDANA)).toBe(false);
    expect(polis.details().members).toHaveLength(1);
    expect(polis.summary()).toMatchObject({ withVoice: 1, withoutVoice: 0 });
  });

  it('набор закрыт — POLIS_ENROLLMENT_CLOSED', () => {
    const polis = create();
    const join = () => polis.join(P1, AIDANA, T1);
    refuses(polis, join, 'POLIS_ENROLLMENT_CLOSED');
  });

  it('занятый id, член, участник — всё раньше закрытого набора', () => {
    const polis = withTwo();
    const taken = () => polis.join(P2, AIDANA, T2);
    const { payload } = refuses(polis, taken, 'POLIS_PERIOD_ID_TAKEN');
    expect(payload).toEqual({ periodId: P2 });
    const already = () => polis.join(P3, AIDANA, T2);
    refuses(polis, already, 'POLIS_ALREADY_PARTICIPANT');
    const member = () => polis.join(P3, LEADER, T2);
    refuses(polis, member, 'POLIS_ALREADY_MEMBER');
  });
});

describe('PolisAr.addParticipant', () => {
  it('набор закрыт — добавить можно; причина — в периоде и записи', () => {
    const polis = create();
    expectOk(polis.addParticipant(add(ERMEK, P1), LEADER, T0));
    expectOk(polis.addParticipant(add(AIDANA, P2, 'оплатила'), INNA, T1));

    expect(polis.participants()).toEqual([
      {
        personId: ERMEK,
        periods: [{ periodId: P1, came: { at: T0, how: 'added' } }],
      },
      {
        personId: AIDANA,
        periods: [
          { periodId: P2, came: { at: T1, how: 'added', basis: 'оплатила' } },
        ],
      },
    ]);
    expect(said(polis)).toMatchObject([
      { kind: 'participantAdded', no: 2, by: LEADER, personId: ERMEK },
      {
        ...{ kind: 'participantAdded', no: 3, at: T1, by: INNA },
        ...{ personId: AIDANA, periodId: P2, basis: 'оплатила' },
      },
    ]);
  });

  it.each([
    ['свой открытый период', ERMEK, P1],
    ['период другого', AIDANA, P1],
    ['законченный период', AIDANA, P2],
    ['id занят, а человек — член', LEADER, P1],
  ])('%s — POLIS_PERIOD_ID_TAKEN', (_, personId, periodId) => {
    const polis = withTwo();
    expectOk(polis.leaveParticipation({}, AIDANA, T2));
    polis.pullEvents();
    const act = () => polis.addParticipant(add(personId, periodId), INNA, T3);
    refuses(polis, act, 'POLIS_PERIOD_ID_TAKEN');
  });

  it('участник, член — свои отказы', () => {
    const polis = withTwo();
    const again = () => polis.addParticipant(add(ERMEK, P3), LEADER, T2);
    refuses(polis, again, 'POLIS_ALREADY_PARTICIPANT');
    const member = () => polis.addParticipant(add(LEADER, P3), LEADER, T2);
    refuses(polis, member, 'POLIS_ALREADY_MEMBER');
  });
});

describe('PolisAr: участие закончено', () => {
  it('ушла и вернулась в один миг — два периода по порядку записи, место в списке прежнее', () => {
    const polis = withTwo();
    expectOk(polis.leaveParticipation({ periodId: P1 }, ERMEK, T2));
    expectOk(polis.addParticipant(add(ERMEK, P3), LEADER, T2));

    expect(polis.participants()).toMatchObject([
      {
        personId: ERMEK,
        periods: [
          { periodId: P1, came: { at: T0 }, gone: { at: T2, how: 'left' } },
          { periodId: P3, came: { at: T2 } },
        ],
      },
      { personId: AIDANA, periods: [{ periodId: P2 }] },
    ]);
    expect(periodsOf(polis, ERMEK)?.[1]).not.toHaveProperty('gone');
    expect(periodsOf(polis, AIDANA)?.[0]).not.toHaveProperty('gone');
    expect(said(polis)).toEqual([
      {
        ...{ kind: 'participantLeft', no: 4, at: T2, by: ERMEK },
        ...{ personId: ERMEK, periodId: P1 },
      },
      expect.objectContaining({ kind: 'participantAdded', no: 5 }),
    ]);
  });

  it('организатор прекратил — причина в периоде и записи; id периода назван или нет', () => {
    const polis = withTwo();
    const about = { personId: AIDANA, basis: 'перестала учиться' };
    expectOk(polis.endParticipation(about, INNA, T2));
    const ermek = { personId: ERMEK, periodId: P1, basis: 'болеет' };
    expectOk(polis.endParticipation(ermek, LEADER, T3));

    expect(periodsOf(polis, AIDANA)).toMatchObject([
      { gone: { at: T2, how: 'ended', basis: 'перестала учиться' } },
    ]);
    expect(said(polis)).toEqual([
      {
        ...{ kind: 'participationEnded', no: 4, at: T2, by: INNA },
        ...{ ...about, periodId: P2 },
      },
      {
        ...{ kind: 'participationEnded', no: 5, at: T3, by: LEADER },
        ...ermek,
      },
    ]);
  });

  /** Ермек ушёл и вернулся: P1 закончен, P3 открыт. */
  const returned = () => {
    const polis = withTwo();
    expectOk(polis.leaveParticipation({}, ERMEK, T2));
    expectOk(polis.addParticipant(add(ERMEK, P3), LEADER, T2));
    polis.pullEvents();
    return polis;
  };

  it.each([
    ['прежний период', P1, 'POLIS_PERIOD_ENDED'],
    ['период другого человека', P2, 'POLIS_PERIOD_NOT_FOUND'],
    ['такого id нет', testUuid('typo'), 'POLIS_PERIOD_NOT_FOUND'],
  ])('%s — %s %s, новый период цел', (_, periodId, code) => {
    const polis = returned();
    const leave = () => polis.leaveParticipation({ periodId }, ERMEK, T3);
    expect(refuses(polis, leave, code).payload).toEqual({ periodId });
    const about = { personId: ERMEK, periodId, basis: 'нет' };
    refuses(polis, () => polis.endParticipation(about, LEADER, T3), code);
  });

  it('открытого периода нет: ушёл, не был, член — POLIS_NOT_PARTICIPANT', () => {
    const polis = withTwo();
    expectOk(polis.leaveParticipation({}, ERMEK, T2));
    polis.pullEvents();
    for (const personId of [ERMEK, INNA, LEADER]) {
      const leave = () => polis.leaveParticipation({}, personId, T3);
      refuses(polis, leave, 'POLIS_NOT_PARTICIPANT');
      const about = { personId, basis: 'нет' };
      const end = () => polis.endParticipation(about, LEADER, T3);
      refuses(polis, end, 'POLIS_NOT_PARTICIPANT');
    }
  });
});

describe('PolisAr.accept: участник стал членом', () => {
  const member = { personId: AIDANA, voice: true, basis: 'дизайн' };

  it('период закончен с пометкой, запись одна — о приёме', () => {
    const polis = withTwo();
    expectOk(polis.accept(member, LEADER, T2));

    expect(periodsOf(polis, AIDANA)).toEqual([
      {
        periodId: P2,
        came: { at: T1, how: 'added', basis: 'оплатила' },
        gone: { at: T2, how: 'accepted', basis: 'дизайн' },
      },
    ]);
    expect(periodsOf(polis, ERMEK)?.[0]).not.toHaveProperty('gone');
    expect(said(polis)).toEqual([
      { kind: 'accepted', no: 4, at: T2, by: LEADER, ...member },
    ]);
  });

  it('ушедшая раньше: день и причина ухода прежние', () => {
    const polis = withTwo();
    expectOk(polis.leaveParticipation({ basis: 'переезд' }, AIDANA, T2));
    expectOk(polis.accept(member, LEADER, T3));
    expect(periodsOf(polis, AIDANA)).toMatchObject([
      { gone: { at: T2, how: 'left', basis: 'переезд' } },
    ]);
  });

  it('не участник — в участниках не появляется; вышел из членов — тоже', () => {
    const polis = create();
    expectOk(polis.accept(member, LEADER, T1));
    expectOk(polis.leave(undefined, AIDANA, T2));
    expect(polis.participants()).toEqual([]);
    expect(polis.snapshot().participants).toBeUndefined();
    expectOk(polis.addParticipant(add(AIDANA, P1), LEADER, T3));
  });
});

describe('PolisAr.setOutcome', () => {
  it('три перемены с возвратом к первой; ставят и ушедшему; чужой итог цел', () => {
    const polis = withTwo();
    const about = { personId: AIDANA };
    expectOk(polis.setOutcome({ ...about, outcome: 'Пройден' }, INNA, T1));
    expect(periodsOf(polis, AIDANA)?.[0]).not.toHaveProperty('gone');
    expectOk(polis.leaveParticipation({}, AIDANA, T1));
    const second = { ...about, outcome: 'Не освоен', basis: 'проверили' };
    expectOk(polis.setOutcome(second, LEADER, T2));
    expectOk(polis.setOutcome({ ...about, outcome: 'Пройден' }, INNA, T3));

    const [ermek, aidana] = polis.participants();
    expect(aidana?.outcome).toEqual({ text: 'Пройден', at: T3, by: INNA });
    expect(ermek).not.toHaveProperty('outcome');
    expect(said(polis)).toEqual([
      {
        ...{ kind: 'outcomeSet', no: 4, at: T1, by: INNA, ...about },
        ...{ outcome: 'Пройден', was: { outcome: null } },
      },
      expect.objectContaining({ kind: 'participantLeft', no: 5 }),
      {
        ...{ kind: 'outcomeSet', no: 6, at: T2, by: LEADER, ...second },
        was: { outcome: 'Пройден' },
      },
      {
        ...{ kind: 'outcomeSet', no: 7, at: T3, by: INNA, ...about },
        ...{ outcome: 'Пройден', was: { outcome: 'Не освоен' } },
      },
    ]);
  });

  it('тот же — POLIS_OUTCOME_SAME, и от другого; участником не был — отказ', () => {
    const polis = withTwo();
    const about = { personId: AIDANA, outcome: 'Пройден' };
    expectOk(polis.setOutcome(about, INNA, T2));
    polis.pullEvents();
    const again = () => polis.setOutcome(about, LEADER, T3);
    refuses(polis, again, 'POLIS_OUTCOME_SAME');
    const member = { personId: LEADER, outcome: 'Пройден' };
    const never = () => polis.setOutcome(member, LEADER, T3);
    refuses(polis, never, 'POLIS_NOT_PARTICIPANT');
  });
});

describe('PolisAr.correctBasis: причины участия', () => {
  it('меняется причина того периода и того конца, чья запись', () => {
    const polis = withTwo();
    const leave = { basis: 'уехала' };
    expectOk(polis.leaveParticipation(leave, AIDANA, T2));
    expectOk(polis.addParticipant(add(AIDANA, P3, 'вернулась'), LEADER, T3));
    const correct = (record: number, was: string, basis: string) =>
      expectOk(polis.correctBasis({ record, was, basis }, LEADER, T3));

    correct(4, 'уехала', 'переезд');
    expect(periodsOf(polis, AIDANA)).toMatchObject([
      { came: { basis: 'оплатила' }, gone: { basis: 'переезд' } },
      { came: { basis: 'вернулась' } },
    ]);
    correct(3, 'оплатила', 'оплата 5 января');
    correct(1, 'учим', 'поток');
    expect(periodsOf(polis, AIDANA)).toMatchObject([
      { came: { basis: 'оплата 5 января' }, gone: { basis: 'переезд' } },
      { came: { basis: 'вернулась' } },
    ]);
  });

  it('прекратили и приняли в члены: новая причина — у конца своего периода', () => {
    const polis = withTwo();
    const end = { personId: ERMEK, basis: 'срок' };
    expectOk(polis.endParticipation(end, LEADER, T2));
    const member = { personId: AIDANA, voice: true, basis: 'дизайн' };
    expectOk(polis.accept(member, LEADER, T2));
    const correct = (record: number, was: string, basis: string) =>
      expectOk(polis.correctBasis({ record, was, basis }, LEADER, T3));

    correct(4, 'срок', 'не платил');
    correct(5, 'дизайн', 'дизайн и вёрстка');
    expect(periodsOf(polis, ERMEK)).toEqual([
      {
        periodId: P1,
        came: { at: T0, how: 'added' },
        gone: { at: T2, how: 'ended', basis: 'не платил' },
      },
    ]);
    expect(periodsOf(polis, AIDANA)).toEqual([
      {
        periodId: P2,
        came: { at: T1, how: 'added', basis: 'оплатила' },
        gone: { at: T2, how: 'accepted', basis: 'дизайн и вёрстка' },
      },
    ]);
  });
});

describe('PolisAr: приложение действует само', () => {
  const SCHOOL = { app: 'open-school' };

  it('добавило, прекратило, назвало итог — автор записей и итога приложение', () => {
    const polis = create();
    const about = { personId: ERMEK, basis: 'по правилам потока' };
    expectOk(polis.addParticipant({ ...about, periodId: P1 }, SCHOOL, T0));
    expectOk(polis.endParticipation(about, SCHOOL, T1));
    const outcome = { ...about, outcome: 'Не закончил' };
    expectOk(polis.setOutcome(outcome, SCHOOL, T2));

    const [ermek] = polis.participants();
    expect(ermek?.outcome).toEqual({ text: 'Не закончил', at: T2, ...SCHOOL });
    const records = said(polis) as object[];
    expect(records).toEqual([
      expect.objectContaining({ kind: 'participantAdded', no: 2, ...SCHOOL }),
      expect.objectContaining({ kind: 'participationEnded', no: 3, ...SCHOOL }),
      expect.objectContaining({ kind: 'outcomeSet', no: 4, ...SCHOOL }),
    ]);
    for (const record of records) expect(record).not.toHaveProperty('by');
    const restored = PolisAr.restore(polis.snapshot());
    expect(restored.participants()).toEqual(polis.participants());
  });

  it('без причины — POLIS_BASIS_REQUIRED раньше прочих отказов; человеку она не нужна', () => {
    const polis = withTwo();
    const again = () => polis.addParticipant(add(ERMEK, P1), SCHOOL, T2);
    refuses(polis, again, 'POLIS_BASIS_REQUIRED');
    const never = { personId: INNA, outcome: 'Пройден' };
    const set = () => polis.setOutcome(never, SCHOOL, T2);
    refuses(polis, set, 'POLIS_BASIS_REQUIRED');

    expectOk(polis.setOutcome({ ...never, personId: ERMEK }, LEADER, T2));
  });
});
