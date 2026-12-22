import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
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
import { RevokeVoiceUc } from './revoke-voice.uc';

let stand: PolisUcStand;
let uc: RevokeVoiceUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new RevokeVoiceUc(stand.deps, stand.module);
});

const VALID = { polisId: POLIS, personId: VERA, basis: 'так решил' };

const revoke = (by = LEADER, input = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('RevokeVoiceUc', () => {
  it('голос снят: автор — вызывающий, день — часы; событие', async () => {
    stand.seedWithVera(true);

    expect(expectOk(await revoke())).toEqual({});

    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.history().at(-1)).toMatchObject({
      kind: 'voiceRevoked',
      at: T1,
      by: LEADER,
      personId: VERA,
      text: 'так решил',
    });
    expect(stand.ctx.published.map((e) => e.name)).toEqual([
      'polis.polis.voiceRevoked',
    ]);
  });

  it('свой день или автор, плохое основание — INPUT_VALIDATION', async () => {
    stand.seedWithVera(true);
    for (const { extra, issue } of REJECTED_DECISIONS) {
      const res = await revoke(LEADER, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('основание не названо — отказ говорит, чего не хватает', async () => {
    stand.seedWithVera(true);
    const res = await uc.handle(withoutBasis(VALID), as(LEADER), TEST_TRACE);
    expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
      BASIS_MISSING,
    ]);
    stand.expectNothingWritten();
  });

  it('нет компании — POLIS_NOT_FOUND', async () => {
    const polisId = testUuid('missing');
    const res = await revoke(LEADER, { polisId });
    expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({ polisId });
    stand.expectNothingWritten();
  });

  it('не руководитель — ACCESS_DENIED', async () => {
    stand.seedWithVera(true);
    expectErr(await revoke(VERA), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('голоса и так нет — POLIS_VOICE_ABSENT', async () => {
    stand.seedWithVera(false);
    expectErr(await revoke(), 'POLIS_VOICE_ABSENT');
    stand.expectNothingWritten();
  });
});
