import { beforeEach, describe, expect, it } from 'bun:test';
import type { PolisAr } from '@polis/domain/polis';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { CorrectBasisUc } from './correct-basis.uc';
import {
  as,
  BASIS_MISSING,
  LEADER,
  MARAT,
  POLIS,
  PolisUcStand,
  REJECTED_DECISIONS,
  T0,
  T1,
  VERA,
  withoutBasis,
} from './polis-uc.fixture';

let stand: PolisUcStand;
let uc: CorrectBasisUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new CorrectBasisUc(stand.deps, stand.module);
});

/** Запись 2 — приём Веры Нурболатом с основанием «дизайн». */
const VALID = { polisId: POLIS, record: 2, basis: 'ведёт стадию' };

const correct = (by = LEADER, input = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

/** Компания записана раньше — и сама, и её события. */
async function store(polis: PolisAr) {
  const events = polis.pullEvents().map((event) => ({
    ...event,
    eventId: crypto.randomUUID(),
    aggregateId: polis.uuid,
  }));
  stand.repo.seed(polis.snapshot());
  await stand.events.put(events);
}

const seedWithVera = () => store(stand.seedWithVera(false));

/** Вера вышла сама: запись 3 — её. */
async function seedLeft() {
  const polis = stand.seedWithVera(false);
  expectOk(polis.leave('переезд', VERA, T0));
  await store(polis);
}

describe('CorrectBasisUc', () => {
  it('основание исправлено — своим событием: автор, день — часы, что было', async () => {
    await seedWithVera();

    expect(expectOk(await correct())).toEqual({});

    const said = { record: 2, field: 'basis', text: 'ведёт стадию' };
    expect(stand.ctx.published).toMatchObject([
      {
        aggregateId: POLIS,
        name: 'polis.polis.wordsCorrected',
        payload: {
          ...{ no: 3, at: T1, by: LEADER, ...said },
          was: { text: 'дизайн' },
        },
      },
    ]);
    expect(stand.repo.saved).toHaveLength(1);
  });

  it('причина хозяина исправляется так же, сам хозяин прежний', async () => {
    const polis = stand.seedWithVera(false);
    const choice = { ownerApp: 'open-school', basis: 'ведём там' };
    expectOk(polis.setOwnerApp(choice, LEADER, T0));
    await store(polis);

    const lines = { record: 3, basis: 'занятия\nтам' };
    expectErr(await correct(LEADER, lines), 'INPUT_VALIDATION');
    expectOk(await correct(LEADER, { record: 3, basis: 'занятия там' }));

    expect(stand.ctx.published).toMatchObject([
      {
        payload: { record: 3, text: 'занятия там', was: { text: 'ведём там' } },
      },
    ]);
    const { ownerApp } = stand.repo.restoredOrThrow(POLIS).details();
    expect(ownerApp).toBe('open-school');
  });

  it('исправляют снова — от нынешних слов, а не от первых', async () => {
    await seedWithVera();
    expectOk(await correct());
    await stand.events.put(stand.ctx.published);

    expectErr(await correct(), 'POLIS_BASIS_SAME');
    expectOk(await correct(LEADER, { basis: 'дизайн' }));

    expect(stand.ctx.published.at(-1)).toMatchObject({
      payload: { no: 4, record: 2, was: { text: 'ведёт стадию' } },
    });
  });

  it('вышедший исправляет причину своего выхода', async () => {
    await seedLeft();
    expectOk(await correct(VERA, { record: 3, basis: 'учёба' }));
    expect(stand.ctx.published).toMatchObject([
      { payload: { by: VERA, record: 3, was: { text: 'переезд' } } },
    ]);
  });

  it('чужое основание — ACCESS_DENIED, даже руководителю', async () => {
    await seedLeft();
    const others = [
      await correct(LEADER, { record: 3 }),
      await correct(VERA, { record: 2 }),
    ];
    for (const res of others) {
      expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
        rule: 'canCorrect',
      });
    }
    stand.expectNothingWritten();
  });

  it('плохое основание или номер — INPUT_VALIDATION', async () => {
    await seedWithVera();
    for (const { extra, issue } of REJECTED_DECISIONS) {
      const res = await correct(LEADER, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    expectErr(await correct(LEADER, { record: 1.5 }), 'INPUT_VALIDATION');
    stand.expectNothingWritten();
  });

  it('основание не названо — отказ говорит, чего не хватает', async () => {
    await seedWithVera();
    const res = await uc.handle(withoutBasis(VALID), as(LEADER), TEST_TRACE);
    expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
      BASIS_MISSING,
    ]);
    stand.expectNothingWritten();
  });

  it('нет компании — POLIS_NOT_FOUND', async () => {
    const polisId = testUuid('missing');
    const res = await correct(LEADER, { polisId });
    expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({ polisId });
    stand.expectNothingWritten();
  });

  it('нет записи с таким номером — POLIS_RECORD_NOT_FOUND, а не «чужое»', async () => {
    await seedWithVera();
    const res = await correct(LEADER, { record: 3 });
    const { payload } = expectErr(res, 'POLIS_RECORD_NOT_FOUND');
    expect(payload).toEqual({ record: 3 });
    stand.expectNothingWritten();
  });

  it('у записи нет основания — POLIS_BASIS_ABSENT', async () => {
    // Описание — запись без основания; слова длиннее предела — отказ о них.
    const polis = stand.seed();
    expectOk(polis.describe('Приложения', LEADER, T0));
    await store(polis);
    expectErr(await correct(), 'POLIS_BASIS_ABSENT');
    const long = await correct(LEADER, { basis: 'я'.repeat(501) });
    expectErr(long, 'INPUT_VALIDATION');
    stand.expectNothingWritten();
  });

  it('причина заведения: исправляет, кто завёл', async () => {
    await store(stand.seed());
    const fix = { record: 1, basis: 'учим людей' };
    expectErr(await correct(VERA, fix), 'ACCESS_DENIED');
    expectOk(await correct(LEADER, fix));
    expect(stand.ctx.published).toMatchObject([
      { payload: { record: 1, was: { text: 'делаем приложения' } } },
    ]);
  });

  describe('предел и вид основания — по записи', () => {
    const REASON = 'Решили на собрании.\nПротокол — example.org/24';
    const tooLong = (max: number) => ({
      path: 'basis',
      message: `Слишком длинно: можно до ${max} знаков`,
    });

    /** Запись 2 — приём Веры, запись 7 — смена руководителя. */
    beforeEach(async () => {
      const polis = stand.seedOrganized();
      const change = { personId: MARAT, basis: REASON };
      expectOk(polis.changeLeader(change, LEADER, T0));
      await store(polis);
    });

    it('смена руководителя: до 4000 знаков в строках, прежняя причина цела', async () => {
      const basis = `Одно.\nДва.\n${'я'.repeat(4000 - 11)}`;
      expectOk(await correct(LEADER, { record: 7, basis }));
      expect(stand.ctx.published).toMatchObject([
        { payload: { record: 7, text: basis, was: { text: REASON } } },
      ]);
    });

    it('смена руководителя: 4001 знак — отказ', async () => {
      const basis = 'я'.repeat(4001);
      const res = await correct(LEADER, { record: 7, basis });
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        tooLong(4000),
      ]);
      stand.expectNothingWritten();
    });

    it('приём: 500 знаков — можно, 501 и 4001 — отказ говорит «до 500»', async () => {
      for (const length of [501, 4001]) {
        const res = await correct(LEADER, { basis: 'я'.repeat(length) });
        expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
          tooLong(500),
        ]);
      }
      stand.expectNothingWritten();
      expectOk(await correct(LEADER, { basis: 'я'.repeat(500) }));
    });

    it('чужая причина — отказ права, а не совет про длину', async () => {
      const wrong = { record: 7, basis: 'я'.repeat(4001) };
      expectErr(await correct(MARAT, wrong), 'ACCESS_DENIED');
    });
  });
});
