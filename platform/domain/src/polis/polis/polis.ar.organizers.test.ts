import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { said } from './polis.ar.fixture';

const ID = testUuid('polis');
const [ARMAN, VERA, MARAT] = [1, 2, 3].map((n) => testUuid(n)) as [
  string,
  string,
  string,
];
/** Член без голоса, когда он в компании. */
const OLEG = testUuid(4);
const T0 = Date.UTC(2026, 11, 23);
const T1 = Date.UTC(2027, 1, 1);
const T2 = Date.UTC(2027, 2, 1);
const T3 = Date.UTC(2027, 3, 1);

const about = (personId: string, basis = 'так решили') => ({ personId, basis });

/** Компания Армана; Вера и Марат — члены с голосом. Записи 1–3. */
const company = () => {
  const polis = expectOk(
    PolisAr.create(
      { uuid: ID, name: 'u7-dev', ...{ leaderId: ARMAN, basis: 'код' } },
      ARMAN,
      T0,
    ),
  );
  expectOk(polis.accept({ ...about(VERA), voice: true }, ARMAN, T0));
  expectOk(polis.accept({ ...about(MARAT), voice: true }, ARMAN, T0));
  polis.pullEvents();
  return polis;
};

/** Та же, и в ней Олег — член без голоса. Записи 1–4. */
const withOleg = () => {
  const polis = company();
  expectOk(polis.accept({ ...about(OLEG), voice: false }, ARMAN, T0));
  polis.pullEvents();
  return polis;
};

/** Компания, где Вера и Марат — организаторы со дня T1. Записи 1–5. */
const organized = () => {
  const polis = company();
  expectOk(polis.addOrganizer(about(VERA), ARMAN, T1));
  expectOk(polis.addOrganizer(about(MARAT), ARMAN, T1));
  polis.pullEvents();
  return polis;
};

/** Записанная раньше: Марат — организатор без голоса, теперь так нельзя. */
const written = () => {
  const { members, ...rest } = organized().snapshot();
  const before = members.map((member) =>
    member.personId === MARAT ? { ...member, voiceSince: undefined } : member,
  );
  return PolisAr.restore({ ...rest, members: before });
};

const hasVoice = (polis: PolisAr, id: string) =>
  polis.details().members.find(({ personId }) => personId === id)?.voice;

/** Кто организатор и с какого дня. */
const group = (polis: PolisAr) =>
  polis
    .details()
    .members.filter((member) => member.organizerSince !== undefined)
    .map((member) => [member.personId, member.organizerSince]);

/** Отказ ничего не оставил: ни события, ни номера, ни другого руководителя. */
function expectUntouched(polis: PolisAr, records: number) {
  expect(polis.snapshot().lastRecord).toBe(records);
  expect(polis.pullEvents()).toEqual([]);
  expect(polis.details().leaderId).toBe(ARMAN);
}

describe('PolisAr: кто организатор', () => {
  it('зарегистрировал — организатор со дня регистрации, принятые — нет', () => {
    const polis = company();
    expect(group(polis)).toEqual([[ARMAN, T0]]);
    const asked = [ARMAN, VERA, MARAT, testUuid('stranger')];
    expect(asked.map((id) => polis.isOrganizedBy(id))).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it('вышел, исключён — выбыл и из группы; вернулся членом — не организатор', () => {
    const polis = organized();
    expectOk(polis.leave(undefined, VERA, T2));
    expectOk(polis.exclude(about(MARAT), ARMAN, T2));
    expect([VERA, MARAT].map((id) => polis.isOrganizedBy(id))).toEqual([
      false,
      false,
    ]);

    expectOk(polis.accept({ ...about(VERA), voice: true }, ARMAN, T3));
    expectOk(polis.accept({ ...about(MARAT), voice: true }, ARMAN, T3));

    expect(group(polis)).toEqual([[ARMAN, T0]]);
  });

  it('из прежней записи без голоса — читается; дать голос и вывести можно', () => {
    const polis = written();
    expect(hasVoice(polis, MARAT)).toBe(false);
    expect(group(polis)).toContainEqual([MARAT, T1]);

    expectOk(polis.grantVoice(about(MARAT), ARMAN, T2));
    expect(hasVoice(polis, MARAT)).toBe(true);

    const removed = written();
    expectOk(removed.removeOrganizer(about(MARAT), ARMAN, T2));
    expect(removed.isOrganizedBy(MARAT)).toBe(false);
  });
});

describe('PolisAr.addOrganizer', () => {
  it('взят член с голосом: день, автор, основание', () => {
    const polis = company();
    expectOk(polis.addOrganizer(about(VERA), ARMAN, T1));

    expectOk(polis.addOrganizer(about(MARAT, 'ведёт проекты'), VERA, T2));

    expect(group(polis)).toEqual([
      [ARMAN, T0],
      [VERA, T1],
      [MARAT, T2],
    ]);
    expect(said(polis).at(-1)).toEqual({
      ...{ no: 5, kind: 'organizerAdded', at: T2, by: VERA },
      ...about(MARAT, 'ведёт проекты'),
    });
  });

  it('не член и вышедший — POLIS_NOT_MEMBER', () => {
    const polis = company();
    expectOk(polis.leave(undefined, VERA, T1));
    polis.pullEvents();
    for (const id of [testUuid('stranger'), VERA]) {
      const res = polis.addOrganizer(about(id), ARMAN, T1);
      expectErr(res, 'POLIS_NOT_MEMBER');
    }
    expectUntouched(polis, 4);
  });

  it('без голоса — POLIS_ORGANIZER_NEEDS_VOICE; дали голос — можно', () => {
    const polis = withOleg();
    const res = polis.addOrganizer(about(OLEG), ARMAN, T1);
    expectErr(res, 'POLIS_ORGANIZER_NEEDS_VOICE');
    expect(polis.isOrganizedBy(OLEG)).toBe(false);
    expectUntouched(polis, 4);

    expectOk(polis.grantVoice(about(OLEG), ARMAN, T1));
    expectOk(polis.addOrganizer(about(OLEG), ARMAN, T2));
    expect(group(polis)).toContainEqual([OLEG, T2]);
  });

  it('уже в группе, но без голоса — всё равно POLIS_ORGANIZER_ALREADY', () => {
    const res = written().addOrganizer(about(MARAT), ARMAN, T2);
    expectErr(res, 'POLIS_ORGANIZER_ALREADY');
  });

  it('уже в группе, и руководитель, — POLIS_ORGANIZER_ALREADY', () => {
    const polis = organized();
    for (const id of [VERA, ARMAN]) {
      const res = polis.addOrganizer(about(id), MARAT, T2);
      expectErr(res, 'POLIS_ORGANIZER_ALREADY');
    }
    expectUntouched(polis, 5);
  });
});

describe('PolisAr.removeOrganizer', () => {
  it('выведен: остаётся членом с голосом; запись; взят снова — новый день', () => {
    const polis = organized();

    expectOk(polis.removeOrganizer(about(VERA, 'отпуск'), MARAT, T2));

    expect(group(polis)).toEqual([
      [ARMAN, T0],
      [MARAT, T1],
    ]);
    expect(polis.details().members[1]).toMatchObject({
      personId: VERA,
      voice: true,
    });
    expect(said(polis)).toEqual([
      {
        ...{ no: 6, kind: 'organizerRemoved', at: T2, by: MARAT },
        ...about(VERA, 'отпуск'),
      },
    ]);

    expectOk(polis.addOrganizer(about(VERA), MARAT, T3));
    expect(group(polis)).toContainEqual([VERA, T3]);
  });

  it('вывести себя можно', () => {
    const polis = organized();
    expectOk(polis.removeOrganizer(about(VERA), VERA, T2));
    expect(polis.isOrganizedBy(VERA)).toBe(false);
  });

  it('руководителя — POLIS_LEADER_PROTECTED, даже ему самому', () => {
    const polis = organized();
    for (const by of [VERA, ARMAN]) {
      const res = polis.removeOrganizer(about(ARMAN), by, T2);
      expectErr(res, 'POLIS_LEADER_PROTECTED');
    }
    expectUntouched(polis, 5);
  });

  it('не в группе: член и посторонний — POLIS_ORGANIZER_ABSENT', () => {
    const polis = company();
    for (const id of [VERA, testUuid('stranger')]) {
      const res = polis.removeOrganizer(about(id), ARMAN, T1);
      expectErr(res, 'POLIS_ORGANIZER_ABSENT');
    }
    expectUntouched(polis, 3);
  });
});

describe('PolisAr.revokeVoice: организатор', () => {
  it('голос не снять, пока он в группе; вывели — можно', () => {
    const polis = organized();
    const res = polis.revokeVoice(about(VERA), ARMAN, T2);
    expectErr(res, 'POLIS_ORGANIZER_NEEDS_VOICE');
    expect(hasVoice(polis, VERA)).toBe(true);
    expectUntouched(polis, 5);

    expectOk(polis.removeOrganizer(about(VERA), ARMAN, T2));
    expectOk(polis.revokeVoice(about(VERA), ARMAN, T3));
    expect(hasVoice(polis, VERA)).toBe(false);
  });

  it('и без голоса, из прежней записи, — POLIS_ORGANIZER_NEEDS_VOICE', () => {
    const res = written().revokeVoice(about(MARAT), ARMAN, T2);
    expectErr(res, 'POLIS_ORGANIZER_NEEDS_VOICE');
  });
});

describe('PolisAr.changeLeader', () => {
  const REASON = 'Решили на собрании.\nПротокол — example.org/24';

  it('новый руководит сразу, прежний — организатор; запись называет обоих', () => {
    const polis = organized();
    const { version } = polis;

    expectOk(polis.changeLeader(about(VERA, REASON), MARAT, T2));

    expect(polis.details().leaderId).toBe(VERA);
    expect(polis.summary().leaderId).toBe(VERA);
    expect(polis.version).toBe(version + 1);
    expect(group(polis)).toEqual([
      [ARMAN, T0],
      [VERA, T1],
      [MARAT, T1],
    ]);
    expect(said(polis)).toEqual([
      {
        ...{ no: 6, kind: 'leaderChanged', at: T2, by: MARAT },
        ...{ ...about(VERA, REASON), previousLeaderId: ARMAN },
      },
    ]);
  });

  it('защищён новый: не исключить, не снять голос, не вывести, не выйти', () => {
    const polis = organized();
    expectOk(polis.changeLeader(about(VERA), ARMAN, T2));
    const [vera, code] = [about(VERA), 'POLIS_LEADER_PROTECTED'] as const;
    expectErr(polis.exclude(vera, ARMAN, T3), code);
    expectErr(polis.revokeVoice(vera, ARMAN, T3), code);
    expectErr(polis.removeOrganizer(vera, ARMAN, T3), code);
    const left = polis.leave(undefined, VERA, T3);
    expectErr(left, 'POLIS_LEADER_CANNOT_LEAVE');
  });

  it('прежний — как любой организатор: снять голос — сначала вывести; выйти', () => {
    const polis = organized();
    expectOk(polis.changeLeader(about(VERA), ARMAN, T2));
    const early = polis.revokeVoice(about(ARMAN), VERA, T3);
    expectErr(early, 'POLIS_ORGANIZER_NEEDS_VOICE');
    expectOk(polis.removeOrganizer(about(ARMAN), VERA, T3));
    expectOk(polis.revokeVoice(about(ARMAN), VERA, T3));
    expectOk(polis.leave('переезд', ARMAN, T3));
    expect(polis.hasMember(ARMAN)).toBe(false);
  });

  it('три смены с возвратом к первому: у каждой записи свой прежний', () => {
    const polis = organized();
    for (const id of [VERA, MARAT, ARMAN]) {
      expectOk(polis.changeLeader(about(id), VERA, T2));
    }
    expect(polis.details().leaderId).toBe(ARMAN);
    expect(said(polis)).toMatchObject([
      { previousLeaderId: ARMAN, personId: VERA },
      { previousLeaderId: VERA, personId: MARAT },
      { previousLeaderId: MARAT, personId: ARMAN },
    ]);
  });

  it('нынешний — POLIS_LEADER_SAME', () => {
    const polis = organized();
    const res = polis.changeLeader(about(ARMAN), VERA, T2);
    expectErr(res, 'POLIS_LEADER_SAME');
    expectUntouched(polis, 5);
  });

  it('не организатор: член с голосом и посторонний — POLIS_ORGANIZER_ABSENT', () => {
    const polis = company();
    for (const id of [VERA, testUuid('stranger')]) {
      const res = polis.changeLeader(about(id), ARMAN, T1);
      expectErr(res, 'POLIS_ORGANIZER_ABSENT');
    }
    expectUntouched(polis, 3);
  });
});
