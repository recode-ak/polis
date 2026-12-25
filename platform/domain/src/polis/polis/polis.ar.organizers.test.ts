import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';

const ID = testUuid('polis');
const [ARMAN, VERA, MARAT] = [1, 2, 3].map((n) => testUuid(n)) as [
  string,
  string,
  string,
];
const T0 = Date.UTC(2026, 11, 23);
const T1 = Date.UTC(2027, 1, 1);
const T2 = Date.UTC(2027, 2, 1);
const T3 = Date.UTC(2027, 3, 1);

const about = (personId: string, basis = 'так решили') => ({ personId, basis });

/** Компания Армана; Вера — член с голосом, Марат — без. Записи 1–3. */
const company = () => {
  const polis = expectOk(
    PolisAr.create({ uuid: ID, name: 'u7-dev', leaderId: ARMAN }, T0),
  );
  expectOk(polis.accept({ ...about(VERA), voice: true }, ARMAN, T0));
  expectOk(polis.accept({ ...about(MARAT), voice: false }, ARMAN, T0));
  polis.pullEvents();
  return polis;
};

/** Та же, где Вера и Марат — организаторы со дня T1. Записи 1–5. */
const organized = () => {
  const polis = company();
  expectOk(polis.addOrganizer(about(VERA), ARMAN, T1));
  expectOk(polis.addOrganizer(about(MARAT), ARMAN, T1));
  polis.pullEvents();
  return polis;
};

/** Кто организатор и с какого дня. */
const group = (polis: PolisAr) =>
  polis
    .details()
    .members.filter((member) => member.organizerSince !== undefined)
    .map((member) => [member.personId, member.organizerSince]);

/** Отказ ничего не оставил: ни записи, ни события, ни другого руководителя. */
function expectUntouched(polis: PolisAr, records: number) {
  expect(polis.history()).toHaveLength(records);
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

  it('голос снят — организатором остаётся, день прежний', () => {
    const polis = organized();
    expectOk(polis.revokeVoice(about(VERA), ARMAN, T2));
    expect(group(polis)).toEqual([
      [ARMAN, T0],
      [VERA, T1],
      [MARAT, T1],
    ]);
  });
});

describe('PolisAr.addOrganizer', () => {
  it('взят член, и без голоса: день, автор, основание; событие', () => {
    const polis = company();
    expectOk(polis.addOrganizer(about(VERA), ARMAN, T1));
    polis.pullEvents();

    expectOk(polis.addOrganizer(about(MARAT, 'ведёт проекты'), VERA, T2));

    expect(group(polis)).toEqual([
      [ARMAN, T0],
      [VERA, T1],
      [MARAT, T2],
    ]);
    expect(polis.history().at(-1)).toEqual({
      no: 5,
      kind: 'organizerAdded',
      at: T2,
      by: VERA,
      personId: MARAT,
      text: 'ведёт проекты',
    });
    expect(polis.pullEvents()).toEqual([
      {
        name: 'polis.polis.organizerAdded',
        payload: { polisId: ID, personId: MARAT },
      },
    ]);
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
  it('выведен: остаётся членом с голосом; запись и событие; взят снова — новый день', () => {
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
    expect(polis.history().at(-1)).toEqual({
      no: 6,
      kind: 'organizerRemoved',
      at: T2,
      by: MARAT,
      personId: VERA,
      text: 'отпуск',
    });
    expect(polis.pullEvents()).toEqual([
      {
        name: 'polis.polis.organizerRemoved',
        payload: { polisId: ID, personId: VERA },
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

describe('PolisAr.changeLeader', () => {
  const REASON = 'Решили на собрании.\nПротокол — example.org/24';

  it('новый руководит сразу, прежний — организатор; запись называет обоих; событие', () => {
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
    expect(polis.history().at(-1)).toEqual({
      no: 6,
      kind: 'leaderChanged',
      at: T2,
      by: MARAT,
      personId: VERA,
      previousLeaderId: ARMAN,
      text: REASON,
    });
    expect(polis.pullEvents()).toEqual([
      {
        name: 'polis.polis.leaderChanged',
        payload: { polisId: ID, leaderId: VERA, previousLeaderId: ARMAN },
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

  it('прежний — как любой член: вывести, снять голос, выйти', () => {
    const polis = organized();
    expectOk(polis.changeLeader(about(VERA), ARMAN, T2));
    expectOk(polis.removeOrganizer(about(ARMAN), VERA, T3));
    expectOk(polis.revokeVoice(about(ARMAN), VERA, T3));
    expectOk(polis.leave('переезд', ARMAN, T3));
    expect(polis.hasMember(ARMAN)).toBe(false);
  });

  it('три смены с возвратом к первому: у каждой записи свой прежний', () => {
    const polis = organized();
    expectOk(polis.grantVoice(about(MARAT), ARMAN, T1));
    for (const id of [VERA, MARAT, ARMAN]) {
      expectOk(polis.changeLeader(about(id), VERA, T2));
    }
    expect(polis.details().leaderId).toBe(ARMAN);
    expect(
      polis
        .history()
        .filter(({ kind }) => kind === 'leaderChanged')
        .map((r) => [r.previousLeaderId, r.personId]),
    ).toEqual([
      [ARMAN, VERA],
      [VERA, MARAT],
      [MARAT, ARMAN],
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

  it('организатор без голоса — POLIS_LEADER_NEEDS_VOICE; дали голос — можно', () => {
    const polis = organized();
    const res = polis.changeLeader(about(MARAT), ARMAN, T2);
    expectErr(res, 'POLIS_LEADER_NEEDS_VOICE');
    expectUntouched(polis, 5);

    expectOk(polis.grantVoice(about(MARAT), ARMAN, T2));
    expectOk(polis.changeLeader(about(MARAT), ARMAN, T2));
  });
});

describe('PolisAr: смена руководителя в истории', () => {
  it('запись находится и по новому, и по прежнему; по автору — нет', () => {
    const polis = organized();
    expectOk(polis.changeLeader(about(VERA), MARAT, T2));
    const numbers = (id: string) => polis.history(id).map((r) => r.no);
    expect(numbers(ARMAN)).toEqual([1, 6]);
    expect(numbers(VERA)).toEqual([2, 4, 6]);
    expect(numbers(MARAT)).toEqual([3, 5]);
  });

  it('peopleIds называет обоих', () => {
    const polis = organized();
    expectOk(polis.changeLeader(about(VERA), MARAT, T2));
    const ids = polis.peopleIds();
    expect(ids.slice(-3).sort()).toEqual([MARAT, VERA, ARMAN].sort());
  });

  it('причина исправлена, и дважды: строки целы, прежние рядом', () => {
    const polis = organized();
    const [first, second, third] = ['Одно.\nДва.', 'Два.\nТри.', 'Четыре'];
    expectOk(polis.changeLeader(about(VERA, first), ARMAN, T1));
    const fix = (basis = '', at = T2) =>
      expectOk(polis.correctBasis({ record: 6, basis }, at));
    fix(second, T2);
    fix(third, T3);

    expect(polis.history().at(-1)).toMatchObject({
      text: third,
      previous: [
        { text: first, correctedAt: T2 },
        { text: second, correctedAt: T3 },
      ],
    });
    expect(polis.details().leaderId).toBe(VERA);
  });

  it('isLeaderChange — только запись о смене', () => {
    const polis = organized();
    expectOk(polis.changeLeader(about(VERA), ARMAN, T1));
    const asked = [1, 5, 6, 7].map((no) => polis.isLeaderChange(no));
    expect(asked).toEqual([false, false, true, false]);
  });
});

describe('PolisAr: новые записи в хранилище', () => {
  const polis = organized();
  expectOk(polis.changeLeader(about(VERA, 'Одно.\nДва.'), ARMAN, T2));
  expectOk(polis.removeOrganizer(about(ARMAN), VERA, T2));
  const { records, ...rest } = polis.snapshot();
  const restore = (kind: string, extra: object) => () =>
    PolisAr.restore({
      ...rest,
      records: records.map((r) => (r.kind === kind ? { ...r, ...extra } : r)),
    } as Parameters<typeof PolisAr.restore>[0]);

  it('читаются как лежат', () => {
    const read = restore('', {})();
    expect(read.history()).toEqual(polis.history());
    expect(read.details()).toEqual(polis.details());
  });

  it.each(['organizerAdded', 'organizerRemoved', 'leaderChanged'])(
    '%s: поле новой версии — исключение',
    (kind) => {
      expect(restore(kind, { extra: 1 })).toThrow();
    },
  );

  it('основание в несколько строк — только у смены руководителя', () => {
    expect(restore('leaderChanged', { basis: 'раз\nдва' })).not.toThrow();
    expect(restore('organizerAdded', { basis: 'раз\nдва' })).toThrow();
  });
});
