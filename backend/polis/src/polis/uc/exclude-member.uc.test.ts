import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { ExcludeMemberUc } from './exclude-member.uc';
import {
  as,
  BASIS_MISSING,
  LEADER,
  POLIS,
  PolisUcStand,
  REJECTED_DECISIONS,
  T1,
  VERA,
  withoutBasis,
} from './polis-uc.fixture';

let stand: PolisUcStand;
let uc: ExcludeMemberUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new ExcludeMemberUc(stand.deps, stand.module);
});

const VALID = { polisId: POLIS, personId: VERA, basis: 'так решил' };

const exclude = (by = LEADER, input = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('ExcludeMemberUc', () => {
  it('человек исключён: автор — вызывающий, день — часы; событие', async () => {
    stand.seedWithVera(false);

    expect(expectOk(await exclude())).toEqual({});

    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.history().at(-1)).toMatchObject({
      kind: 'excluded',
      at: T1,
      by: LEADER,
      personId: VERA,
      text: 'так решил',
    });
    expect(stand.ctx.published.map((e) => e.name)).toEqual([
      'polis.polis.memberExcluded',
    ]);
  });

  it('свой день или автор, плохое основание — INPUT_VALIDATION', async () => {
    stand.seedWithVera(false);
    for (const { extra, issue } of REJECTED_DECISIONS) {
      const res = await exclude(LEADER, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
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
    const res = await exclude(LEADER, { polisId });
    expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({ polisId });
    stand.expectNothingWritten();
  });

  it('не руководитель — ACCESS_DENIED', async () => {
    stand.seedWithVera(false);
    expectErr(await exclude(VERA), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('не член — POLIS_NOT_MEMBER', async () => {
    stand.seed();
    expectErr(await exclude(), 'POLIS_NOT_MEMBER');
    stand.expectNothingWritten();
  });
});
