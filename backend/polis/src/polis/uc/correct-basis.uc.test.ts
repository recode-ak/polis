import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { CorrectBasisUc } from './correct-basis.uc';
import {
  as,
  BASIS_MISSING,
  LEADER,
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

/** Запись 2 — приём Веры руководителем с основанием «дизайн». */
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

  it('свой день или автор, плохое основание или номер — INPUT_VALIDATION', async () => {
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
});
