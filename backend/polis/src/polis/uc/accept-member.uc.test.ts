import { beforeEach, describe, expect, it } from 'bun:test';
import { GetUsersByIdsUcDef, UserModuleDef } from '@polis/domain/user/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { AcceptMemberUc } from './accept-member.uc';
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
let uc: AcceptMemberUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new AcceptMemberUc(stand.deps, stand.module);
});

const VALID = { polisId: POLIS, personId: VERA, voice: true, basis: 'дизайн' };

const accept = (by = LEADER, input = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('AcceptMemberUc', () => {
  it('человек принят: автор — вызывающий, день — часы; событие', async () => {
    stand.seed();

    expect(expectOk(await accept())).toEqual({});

    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.history().at(-1)).toMatchObject({
      kind: 'accepted',
      at: T1,
      by: LEADER,
      personId: VERA,
      voice: true,
      text: 'дизайн',
    });
    expect(stand.ctx.published.map((e) => e.name)).toEqual([
      'polis.polis.memberAccepted',
    ]);
  });

  it('свой день или автор, плохое основание — INPUT_VALIDATION', async () => {
    stand.seed();
    for (const { extra, issue } of REJECTED_DECISIONS) {
      const res = await accept(LEADER, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('основание не названо — отказ говорит, чего не хватает', async () => {
    stand.seed();
    const res = await uc.handle(withoutBasis(VALID), as(LEADER), TEST_TRACE);
    expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
      BASIS_MISSING,
    ]);
    stand.expectNothingWritten();
  });

  it('нет компании — POLIS_NOT_FOUND', async () => {
    const polisId = testUuid('missing');
    const res = await accept(LEADER, { polisId });
    expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({ polisId });
    stand.expectNothingWritten();
  });

  it('не руководитель, хоть и член с голосом, — ACCESS_DENIED', async () => {
    stand.seedWithVera(true);
    const res = await accept(VERA, { personId: testUuid('oleg') });
    expectErr(res, 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('уже член — POLIS_ALREADY_MEMBER', async () => {
    stand.seedWithVera(false);
    expectErr(await accept(), 'POLIS_ALREADY_MEMBER');
    stand.expectNothingWritten();
  });

  it('сервис людей человека не знает — POLIS_PERSON_UNKNOWN', async () => {
    stand.seed();
    const personId = testUuid('stranger');
    const res = await accept(LEADER, { personId });
    expect(expectErr(res, 'POLIS_PERSON_UNKNOWN').payload).toEqual({
      personIds: [personId],
    });
    stand.expectNothingWritten();
  });

  it('сервис людей молчит — SERVICE_UNAVAILABLE, а не «человека нет»; не принят', async () => {
    stand.seed();
    stand.silence();
    const error = expectErr(await accept(), 'SERVICE_UNAVAILABLE');
    expect(error.payload).toEqual({ service: UserModuleDef.name });
    stand.expectNothingWritten();
  });

  it('сервис людей сломался — его отказ как есть', async () => {
    stand.seed();
    stand.users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVER_INTERNAL.err(),
    );
    expectErr(await accept(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
