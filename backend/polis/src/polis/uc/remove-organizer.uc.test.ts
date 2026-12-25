import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';

import {
  as,
  BASIS_MISSING,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  PolisUcStand,
  REJECTED_DECISIONS,
  T1,
  VERA,
  withoutBasis,
} from './polis-uc.fixture';
import { RemoveOrganizerUc } from './remove-organizer.uc';

let stand: PolisUcStand;
let uc: RemoveOrganizerUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new RemoveOrganizerUc(stand.deps, stand.module);
  stand.seedOrganized();
});

const VALID = { polisId: POLIS, personId: MARAT, basis: 'так решили' };

const act = (by = VERA, input = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('RemoveOrganizerUc', () => {
  it('выведен из организаторов: автор — вызывающий, день — часы; событие', async () => {
    expect(expectOk(await act())).toEqual({});

    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.history().at(-1)).toMatchObject({
      kind: 'organizerRemoved',
      at: T1,
      by: VERA,
      personId: MARAT,
      text: 'так решили',
    });
    expect(stand.ctx.published.map((e) => e.name)).toEqual([
      'polis.polis.organizerRemoved',
    ]);
  });

  it('плохое основание — INPUT_VALIDATION', async () => {
    for (const { extra, issue } of REJECTED_DECISIONS) {
      const res = await act(VERA, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('основание не названо — отказ говорит, чего не хватает', async () => {
    const res = await uc.handle(withoutBasis(VALID), as(VERA), TEST_TRACE);
    expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
      BASIS_MISSING,
    ]);
    stand.expectNothingWritten();
  });

  it('нет компании — POLIS_NOT_FOUND', async () => {
    const polisId = testUuid('missing');
    const res = await act(VERA, { polisId });
    expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({ polisId });
    stand.expectNothingWritten();
  });

  it.each([
    ['руководитель', LEADER, 'POLIS_LEADER_PROTECTED'],
    ['не организатор', OLEG, 'POLIS_ORGANIZER_ABSENT'],
  ] as const)('%s — отказ с причиной', async (_, personId, code) => {
    expectErr(await act(VERA, { personId }), code);
    stand.expectNothingWritten();
  });
});
