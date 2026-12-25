import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { AddOrganizerUc } from './add-organizer.uc';
import {
  as,
  BASIS_MISSING,
  DANA,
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

let stand: PolisUcStand;
let uc: AddOrganizerUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new AddOrganizerUc(stand.deps, stand.module);
  stand.seedWithDana();
});

const VALID = { polisId: POLIS, personId: OLEG, basis: 'так решили' };

const act = (by = VERA, input = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('AddOrganizerUc', () => {
  it('взят в организаторы: автор — вызывающий, день — часы; событие', async () => {
    expect(expectOk(await act())).toEqual({});

    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.isOrganizedBy(OLEG)).toBe(true);
    expect(stand.ctx.published).toMatchObject([
      {
        name: 'polis.polis.organizerAdded',
        payload: { at: T1, by: VERA, personId: OLEG, basis: 'так решили' },
      },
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
    ['посторонний', testUuid('stranger'), 'POLIS_NOT_MEMBER'],
    ['член без голоса', DANA, 'POLIS_ORGANIZER_NEEDS_VOICE'],
    ['уже в группе', MARAT, 'POLIS_ORGANIZER_ALREADY'],
    ['руководитель', LEADER, 'POLIS_ORGANIZER_ALREADY'],
  ] as const)('%s — отказ с причиной', async (_, personId, code) => {
    expectErr(await act(VERA, { personId }), code);
    stand.expectNothingWritten();
  });
});
