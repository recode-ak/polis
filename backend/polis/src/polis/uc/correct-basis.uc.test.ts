import { beforeEach, describe, expect, it } from 'bun:test';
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

/** Вера вышла сама: запись 3 — её. */
function seedLeft() {
  const polis = stand.seedWithVera(false);
  expectOk(polis.leave('переезд', VERA, T0));
  stand.repo.seed(polis.snapshot());
}

describe('CorrectBasisUc', () => {
  it('основание исправлено: прежнее рядом, день — часы; события нет', async () => {
    stand.seedWithVera(false);

    expect(expectOk(await correct())).toEqual({});

    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.history()).toHaveLength(2);
    expect(polis.history().at(-1)).toMatchObject({
      at: T0,
      by: LEADER,
      text: 'ведёт стадию',
      previous: [{ text: 'дизайн', correctedAt: T1 }],
    });
    expect(stand.ctx.published).toEqual([]);
  });

  it('вышедший исправляет причину своего выхода', async () => {
    seedLeft();
    expectOk(await correct(VERA, { record: 3, basis: 'учёба' }));
    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.history().at(-1)?.text).toBe('учёба');
  });

  it('чужое основание — ACCESS_DENIED, даже руководителю', async () => {
    seedLeft();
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
    stand.seedWithVera(false);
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
    stand.seedWithVera(false);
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
    stand.seedWithVera(false);
    const res = await correct(LEADER, { record: 3 });
    const { payload } = expectErr(res, 'POLIS_RECORD_NOT_FOUND');
    expect(payload).toEqual({ record: 3 });
    stand.expectNothingWritten();
  });

  it('у записи нет основания — POLIS_BASIS_ABSENT', async () => {
    stand.seed();
    const res = await correct(LEADER, { record: 1 });
    expectErr(res, 'POLIS_BASIS_ABSENT');
    stand.expectNothingWritten();
  });

  describe('предел и вид основания — по записи', () => {
    const REASON = 'Решили на собрании.\nПротокол — example.org/24';
    const tooLong = (max: number) => ({
      path: 'basis',
      message: `Слишком длинно: можно до ${max} знаков`,
    });

    /** Запись 2 — приём Веры, запись 7 — смена руководителя. */
    const seedChanged = () => {
      const polis = stand.seedOrganized();
      const change = { personId: MARAT, basis: REASON };
      expectOk(polis.changeLeader(change, LEADER, T0));
      stand.repo.seed(polis.snapshot());
    };
    beforeEach(seedChanged);

    it('смена руководителя: до 4000 знаков в строках, прежняя причина цела', async () => {
      const basis = `Одно.\nДва.\n${'я'.repeat(4000 - 11)}`;
      expectOk(await correct(LEADER, { record: 7, basis }));
      const last = stand.repo.restoredOrThrow(POLIS).history().at(-1);
      expect(last).toMatchObject({
        text: basis,
        previous: [{ text: REASON, correctedAt: T1 }],
      });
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
