import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { said } from './polis.ar.fixture';
import { PolisClosing } from './polis-closing';

// Организатор родителя входит в полис сам: кем он там был и кем стал.

const TEAM = testUuid('team');
const [ARMAN, VERA, OLEG] = ['arman', 'vera', 'oleg'].map((name) =>
  testUuid(name),
) as [string, string, string];
const T0 = Date.UTC(2026, 11, 23);
const T1 = Date.UTC(2027, 1, 1);
const T2 = Date.UTC(2027, 2, 1);
const from = { polisId: testUuid('school'), name: 'U7 School' };
const basis = 'ментор пропал';
const ENTRY = { from, basis };

/** Поток внутри школы, ведёт его Арман. Запись 1. */
const team = () => {
  const polis = expectOk(
    PolisAr.create(
      {
        ...{ uuid: TEAM, name: 'Поток', leaderId: ARMAN, basis: 'учим' },
        place: { kind: 'project', parent: from },
      },
      ARMAN,
      T0,
    ),
  );
  polis.pullEvents();
  return polis;
};

/** Тот же поток, где Вера — член. Записи 1–2. */
const withVera = (voice: boolean) => {
  const polis = team();
  const vera = { personId: VERA, voice, basis: 'дизайн' };
  expectOk(polis.accept(vera, ARMAN, T0));
  polis.pullEvents();
  return polis;
};

const memberOf = (polis: PolisAr, id: string) =>
  polis.details().members.find(({ personId }) => personId === id);

const entered = (no: number, at = T1) => ({
  ...{ kind: 'entered', no, at, by: VERA, personId: VERA, from, basis },
});

describe('PolisAr.enter', () => {
  it('чужой — член с голосом и организатор с этого дня; запись одна, с родителем и причиной', () => {
    const polis = team();

    expectOk(polis.enter(ENTRY, VERA, T1));

    expect(memberOf(polis, VERA)).toEqual({
      ...{ personId: VERA, since: T1, voice: true },
      ...{ voiceSince: T1, organizerSince: T1 },
    });
    expect(said(polis)).toEqual([entered(2)]);
    expect(polis.details().leaderId).toBe(ARMAN);
  });

  it('член без голоса — прежний день членства, голос и место с этого дня; второй записи нет', () => {
    const polis = withVera(false);

    expectOk(polis.enter(ENTRY, VERA, T1));

    expect(memberOf(polis, VERA)).toEqual({
      ...{ personId: VERA, since: T0, voice: true },
      ...{ voiceSince: T1, organizerSince: T1 },
    });
    expect(polis.details().members).toHaveLength(2);
    expect(said(polis)).toEqual([entered(3)]);
  });

  it('член с голосом — день голоса прежний', () => {
    const polis = withVera(true);

    expectOk(polis.enter(ENTRY, VERA, T1));

    expect(memberOf(polis, VERA)).toMatchObject({
      ...{ since: T0, voiceSince: T0, organizerSince: T1 },
    });
  });

  it('участник — период закончен этой же записью, с её причиной', () => {
    const polis = team();
    const vera = { personId: VERA, periodId: testUuid('p1') };
    expectOk(polis.addParticipant(vera, ARMAN, T0));
    polis.pullEvents();

    expectOk(polis.enter(ENTRY, VERA, T1));

    expect(polis.participants()[0]?.periods).toMatchObject([
      { gone: { at: T1, how: 'accepted', basis } },
    ]);
    expect(said(polis)).toEqual([entered(3)]);

    const words = { record: 3, was: basis, basis: 'ментор уехал' };
    expectOk(polis.correctBasis(words, VERA, T2));
    expect(polis.participants()[0]?.periods[0]?.gone?.basis).toBe(
      'ментор уехал',
    );
  });

  it('ушедший участник — его прошлый период прежний', () => {
    const polis = team();
    const vera = { personId: VERA, periodId: testUuid('p1') };
    expectOk(polis.addParticipant(vera, ARMAN, T0));
    expectOk(polis.leaveParticipation({}, VERA, T0));

    expectOk(polis.enter(ENTRY, VERA, T1));

    expect(polis.participants()[0]?.periods).toMatchObject([
      { gone: { at: T0, how: 'left' } },
    ]);
  });

  it('уже организатор, руководитель — отказ, записи нет', () => {
    const polis = team();
    expectOk(polis.enter(ENTRY, VERA, T1));
    polis.pullEvents();

    for (const by of [VERA, ARMAN]) {
      expectErr(polis.enter(ENTRY, by, T2), 'POLIS_ORGANIZER_ALREADY');
    }

    expect(polis.snapshot().lastRecord).toBe(2);
    expect(polis.pullEvents()).toEqual([]);
  });

  it('вышел — входит заново: второй записью', () => {
    const polis = team();
    expectOk(polis.enter(ENTRY, VERA, T1));
    expectOk(polis.leave(undefined, VERA, T1));
    expect(polis.isOrganizedBy(VERA)).toBe(false);

    expectOk(polis.enter(ENTRY, VERA, T2));

    expect(said(polis)).toMatchObject([
      entered(2),
      { kind: 'left', personId: VERA },
      entered(4, T2),
    ]);
  });

  it('вошедший ведёт полис: берёт Олега и ставит его руководителем', () => {
    const polis = team();
    expectOk(polis.enter(ENTRY, VERA, T1));

    const oleg = { personId: OLEG, basis };
    expectOk(polis.accept({ ...oleg, voice: true }, VERA, T2));
    expectOk(polis.addOrganizer(oleg, VERA, T2));
    expectOk(polis.changeLeader(oleg, VERA, T2));

    expect(polis.details().leaderId).toBe(OLEG);
  });

  it('закрытый полис вход принимает и остаётся закрытым', () => {
    const polis = team();
    const school = expectOk(
      PolisAr.create(
        { uuid: from.polisId, name: from.name, leaderId: VERA, basis: 'учим' },
        VERA,
        T0,
      ),
    );
    expectOk(new PolisClosing(polis, school).run('сделано', ARMAN, T1));

    expectOk(polis.enter(ENTRY, VERA, T2));

    expect(polis.isOrganizedBy(VERA)).toBe(true);
    expect(polis.isClosed).toBe(true);
  });
});
