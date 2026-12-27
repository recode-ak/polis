import { describe, expect, it } from 'bun:test';
import type { DomainError, Result } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { said } from './polis.ar.fixture';
import { PolisClosing } from './polis-closing';

// Полис закрылся вслед за проектом: что он ещё принимает и кем его люди стали
// в родителе.

const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
const INNA = testUuid('inna');
const DANA = testUuid('dana');
const ERMEK = testUuid('ermek');
/** Закрывает: ни там, ни там не состоит. */
const GULNARA = testUuid('gulnara');
const T0 = Date.UTC(2027, 0, 10);
const T1 = Date.UTC(2027, 1, 3);
const T2 = Date.UTC(2027, 4, 14);
const [P1, P2] = [testUuid('p1'), testUuid('p2')];
const COMPANY = testUuid('company');
const TEAM = testUuid('team');
const basis = 'Проект «Заказ» выполнен';
const why = 'так решили';

const company = () => {
  const input = { uuid: COMPANY, name: 'u7-dev', leaderId: LEADER };
  const polis = expectOk(PolisAr.create({ ...input, basis: why }, LEADER, T0));
  polis.pullEvents();
  return polis;
};
const join = (polis: PolisAr, personId: string, voice: boolean) => {
  expectOk(polis.accept({ personId, voice, basis: why }, LEADER, T0));
  polis.pullEvents();
};

/** Команда Веры: Инна — с голосом, Дана — без, Ермек — участник, набор открыт. */
const team = () => {
  const place = {
    kind: 'project',
    parent: { polisId: COMPANY, name: 'u7-dev' },
  } as const;
  const input = { uuid: TEAM, name: 'Команда', leaderId: VERA, place };
  const polis = expectOk(PolisAr.create({ ...input, basis: why }, VERA, T0));
  join(polis, INNA, true);
  join(polis, DANA, false);
  const ermek = { personId: ERMEK, periodId: P1 };
  expectOk(polis.addParticipant(ermek, VERA, T0));
  expectOk(polis.openEnrollment(VERA, T0));
  polis.pullEvents();
  return polis;
};
const from = { polisId: TEAM, name: 'Команда' };
const close = (polis: PolisAr, parent: PolisAr, at = T2) =>
  expectOk(new PolisClosing(polis, parent).run(basis, GULNARA, at));
const roleOf = (polis: PolisAr, personId: string) =>
  polis.details().members.find((member) => member.personId === personId);

describe('PolisClosing: переход в родителя', () => {
  it('посторонние родителю стали членами: голоса и организаторы — с голосом, член — без; участник не перешёл', () => {
    const [polis, parent] = [team(), company()];

    expect(close(polis, parent)).toEqual({
      moved: [
        { personId: VERA, voice: true },
        { personId: INNA, voice: true },
        { personId: DANA, voice: false },
      ],
    });

    const since = { since: T2, organizerSince: undefined };
    const voiced = { ...since, voice: true, voiceSince: T2 };
    expect(parent.details().members.slice(1)).toEqual([
      { personId: VERA, ...voiced },
      { personId: INNA, ...voiced },
      { personId: DANA, ...since, voice: false, voiceSince: undefined },
    ]);
    expect(said(parent)).toEqual(
      [VERA, INNA, DANA].map((personId, i) => ({
        ...{ kind: 'moved', no: i + 2, at: T2, by: GULNARA },
        ...{ personId, voice: personId !== DANA, from, basis },
      })),
    );
    expect(parent.hasMember(ERMEK)).toBe(false);
    expect(parent.participants()).toEqual([]);
  });

  it('кто в родителе не ниже — без перемен и без записи; член без голоса получил голос', () => {
    const [polis, parent] = [team(), company()];
    join(parent, VERA, true);
    expectOk(parent.addOrganizer({ personId: VERA, basis: why }, LEADER, T1));
    join(parent, DANA, true);
    join(parent, INNA, false);
    parent.pullEvents();
    const before = [VERA, DANA].map((id) => roleOf(parent, id));

    expect(close(polis, parent).moved).toEqual([
      { personId: INNA, voice: true },
    ]);

    expect([VERA, DANA].map((id) => roleOf(parent, id))).toEqual(before);
    expect(roleOf(parent, INNA)).toMatchObject({ since: T0, voiceSince: T2 });
    expect(parent.details().members).toHaveLength(4);
    expect(said(parent)).toMatchObject([{ kind: 'moved', personId: INNA }]);
  });

  it('никому не прибавилось — родитель не изменился вовсе', () => {
    const [polis, parent] = [team(), company()];
    for (const id of [VERA, INNA]) join(parent, id, true);
    join(parent, DANA, false);
    const before = parent.snapshot();

    expect(close(polis, parent)).toEqual({ moved: [] });

    expect(parent.snapshot()).toEqual(before);
    expect(polis.isClosed).toBe(true);
  });

  it('исключённый и вышедший вернулись; участник стал членом, период закрыт тем же основанием', () => {
    const [polis, parent] = [team(), company()];
    join(parent, INNA, true);
    expectOk(parent.exclude({ personId: INNA, basis: why }, LEADER, T1));
    const dana = { personId: DANA, periodId: P2 };
    expectOk(parent.addParticipant(dana, LEADER, T1));
    parent.pullEvents();

    close(polis, parent);

    expect(roleOf(parent, INNA)).toMatchObject({ since: T2, voice: true });
    expect(roleOf(parent, DANA)).toMatchObject({ since: T2, voice: false });
    const gone = { at: T2, how: 'accepted', basis };
    expect(parent.participants()).toMatchObject([
      { personId: DANA, periods: [{ periodId: P2, gone }] },
    ]);
    expect(said(parent).map((one) => 'personId' in one)).toHaveLength(3);
  });

  it('основание перехода исправили — и в записи, и в конце периода', () => {
    const [polis, parent] = [team(), company()];
    const dana = { personId: DANA, periodId: P2 };
    expectOk(parent.addParticipant(dana, LEADER, T1));
    close(polis, parent);
    const record = parent.snapshot().lastRecord;

    const words = { record, was: basis, basis: 'Сайт сдан' };
    expectOk(parent.correctBasis(words, GULNARA, T2));

    expect(parent.participants()[0]?.periods[0]?.gone).toMatchObject({
      basis: 'Сайт сдан',
    });
  });

  it('родитель закрыт — недостижимо, но люди переходят: дело не запирается', () => {
    const [polis, parent] = [team(), company()];
    close(parent, company());
    expect(close(polis, parent).moved).toHaveLength(3);
  });
});

describe('PolisClosing: сам полис', () => {
  it('закрыт со дня закрытия, с основанием; набор тоже, люди как были', () => {
    const polis = team();
    const { members } = polis.details();

    close(polis, company());

    expect(polis.isClosed).toBe(true);
    const closed = { at: T2, basis };
    for (const seen of [polis.details(), polis.summary()]) {
      expect(seen.closed).toEqual(closed);
      expect(seen.enrollmentOpen).toBeUndefined();
    }
    expect(polis.details().members).toEqual(members);
    expect(polis.participants()[0]?.periods[0]?.gone).toBeUndefined();
    expect(said(polis)).toEqual([
      { kind: 'closed', no: 6, at: T2, by: GULNARA, basis },
    ]);
  });

  it('уже закрыт — ничего не меняет ни в нём, ни в родителе', () => {
    const [polis, parent] = [team(), company()];
    close(polis, parent);
    expectOk(parent.exclude({ personId: INNA, basis: why }, LEADER, T2));
    const before = [polis.snapshot(), parent.snapshot()];

    expect(close(polis, parent, T2 + 1)).toEqual({ moved: [] });

    expect([polis.snapshot(), parent.snapshot()]).toEqual(before);
  });

  it('открытый о закрытии молчит', () => {
    const polis = team();
    expect(polis.isClosed).toBe(false);
    expect(polis.details().closed).toBeUndefined();
    expect(polis.summary().closed).toBeUndefined();
  });

  it('основание закрытия исправили — новое и в полисе, и в записи', () => {
    const polis = team();
    close(polis, company());
    const words = { record: 6, was: basis, basis: 'Сайт сдан' };
    polis.pullEvents();

    expectOk(polis.correctBasis(words, GULNARA, T2 + 1));

    expect(polis.details().closed).toEqual({ at: T2, basis: 'Сайт сдан' });
    expect(said(polis)).toMatchObject([
      { kind: 'wordsCorrected', record: 6, was: { text: basis } },
    ]);
  });
});

const about = (personId: string) => ({ personId, basis: why });

describe('Закрытый полис', () => {
  type Act = (polis: PolisAr) => Result<unknown, DomainError>;
  const REFUSED: readonly (readonly [string, Act])[] = [
    ['имя', (p) => p.rename('Команда', VERA, T2)],
    ['описание', (p) => p.describe('Делаем', VERA, T2)],
    ['путь к голосу', (p) => p.setVoicePath('Сдать', VERA, T2)],
    ['приём', (p) => p.accept({ ...about(ERMEK), voice: true }, VERA, T2)],
    ['голос', (p) => p.grantVoice(about(DANA), VERA, T2)],
    ['снять голос', (p) => p.revokeVoice(about(VERA), VERA, T2)],
    ['исключить', (p) => p.exclude(about(VERA), VERA, T2)],
    ['организатор', (p) => p.addOrganizer(about(INNA), VERA, T2)],
    ['вывести', (p) => p.removeOrganizer(about(VERA), VERA, T2)],
    ['руководитель', (p) => p.changeLeader(about(VERA), VERA, T2)],
    ['открыть набор', (p) => p.openEnrollment(VERA, T2)],
    ['закрыть набор', (p) => p.closeEnrollment(VERA, T2)],
    ['вступить', (p) => p.join(P2, GULNARA, T2)],
    [
      'добавить участника',
      (p) => p.addParticipant({ personId: GULNARA, periodId: P2 }, VERA, T2),
    ],
    ['прекратить участие', (p) => p.endParticipation(about(ERMEK), VERA, T2)],
  ];

  it.each(REFUSED)('%s — POLIS_CLOSED, ничего не меняется', (_, act) => {
    const polis = team();
    close(polis, company());
    const before = polis.snapshot();
    polis.pullEvents();

    expectErr(act(polis), 'POLIS_CLOSED');

    expect(polis.snapshot()).toEqual(before);
    expect(said(polis)).toEqual([]);
  });

  it('повтор с занятым id периода слышит «id занят», а не «закрыт»', () => {
    const polis = team();
    close(polis, company());
    expectErr(polis.join(P1, ERMEK, T2), 'POLIS_PERIOD_ID_TAKEN');
    const again = { personId: ERMEK, periodId: P1 };
    const res = polis.addParticipant(again, VERA, T2);
    expectErr(res, 'POLIS_PERIOD_ID_TAKEN');
  });

  it('итог, уход члена и участника, хозяин — можно; руководитель остаётся', () => {
    const polis = team();
    close(polis, company());

    const outcome = { personId: ERMEK, outcome: 'Прошёл' };
    expectOk(polis.setOutcome(outcome, VERA, T2));
    expectOk(polis.leaveParticipation({}, ERMEK, T2));
    expectOk(polis.leave(undefined, DANA, T2));
    const owner = { ownerApp: 'open-school', basis: why };
    expectOk(polis.setOwnerApp(owner, VERA, T2));

    const res = polis.leave(undefined, VERA, T2);
    expectErr(res, 'POLIS_LEADER_CANNOT_LEAVE');
  });
});
