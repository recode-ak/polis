import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { ExcludeMemberUc } from './exclude-member.uc';
import {
  as,
  LEADER,
  POLIS,
  PolisUcStand,
  REJECTED_DECISIONS,
  T1,
  VERA,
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

function expectNothingWritten() {
  expect(stand.repo.saved).toEqual([]);
  expect(stand.ctx.published).toEqual([]);
}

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
    for (const input of REJECTED_DECISIONS) {
      expectErr(await exclude(LEADER, input), 'INPUT_VALIDATION');
    }
    expectNothingWritten();
  });

  it('нет компании — POLIS_NOT_FOUND', async () => {
    const polisId = testUuid('missing');
    const res = await exclude(LEADER, { polisId });
    expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({ polisId });
    expectNothingWritten();
  });

  it('не руководитель — ACCESS_DENIED', async () => {
    stand.seedWithVera(false);
    expectErr(await exclude(VERA), 'ACCESS_DENIED');
    expectNothingWritten();
  });

  it('не член — POLIS_NOT_MEMBER', async () => {
    stand.seed();
    expectErr(await exclude(), 'POLIS_NOT_MEMBER');
    expectNothingWritten();
  });
});
