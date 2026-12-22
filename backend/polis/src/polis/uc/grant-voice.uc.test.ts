import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { GrantVoiceUc } from './grant-voice.uc';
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
let uc: GrantVoiceUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new GrantVoiceUc(stand.deps, stand.module);
});

const VALID = { polisId: POLIS, personId: VERA, basis: 'так решил' };

const grant = (by = LEADER, input = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('GrantVoiceUc', () => {
  it('голос дан: автор — вызывающий, день — часы; событие', async () => {
    stand.seedWithVera(false);

    expect(expectOk(await grant())).toEqual({});

    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.history().at(-1)).toMatchObject({
      kind: 'voiceGranted',
      at: T1,
      by: LEADER,
      personId: VERA,
      text: 'так решил',
    });
    expect(stand.ctx.published.map((e) => e.name)).toEqual([
      'polis.polis.voiceGranted',
    ]);
  });

  it('свой день или автор, плохое основание — INPUT_VALIDATION', async () => {
    stand.seedWithVera(false);
    for (const { extra, issue } of REJECTED_DECISIONS) {
      const res = await grant(LEADER, extra);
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
    const res = await grant(LEADER, { polisId });
    expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({ polisId });
    stand.expectNothingWritten();
  });

  it('не руководитель — ACCESS_DENIED', async () => {
    stand.seedWithVera(false);
    expectErr(await grant(VERA), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('голос уже есть — POLIS_VOICE_ALREADY', async () => {
    stand.seedWithVera(true);
    expectErr(await grant(), 'POLIS_VOICE_ALREADY');
    stand.expectNothingWritten();
  });
});
