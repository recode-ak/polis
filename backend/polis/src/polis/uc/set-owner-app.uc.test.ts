import { beforeEach, describe, expect, it } from 'bun:test';
import { GuestCaller, SystemCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import {
  as,
  BASIS_MISSING,
  POLIS,
  PolisUcStand,
  REJECTED_DECISIONS,
  T1,
  VERA,
  withoutBasis,
} from './polis-uc.fixture';
import { SetOwnerAppUc } from './set-owner-app.uc';

let stand: PolisUcStand;
let uc: SetOwnerAppUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new SetOwnerAppUc(stand.deps, stand.module);
  stand.seedOrganized();
});

const VALID = {
  polisId: POLIS,
  ownerApp: 'open-school',
  basis: 'ведём в ней',
} as const;

const act = (input = {}) =>
  uc.handle({ ...VALID, ...input }, as(VERA), TEST_TRACE);

const issuesOf = async (input: object) =>
  expectErr(await act(input), 'INPUT_VALIDATION').payload.issues;

describe('SetOwnerAppUc', () => {
  it('хозяин назван: автор — вызывающий, день — часы; событие', async () => {
    expect(expectOk(await act())).toEqual({});

    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.details().ownerApp).toBe('open-school');
    const said = { at: T1, by: VERA, basis: 'ведём в ней' };
    expect(stand.ctx.published).toMatchObject([
      {
        name: 'polis.polis.ownerAppSet',
        payload: { ...said, ownerApp: 'open-school', was: { ownerApp: null } },
      },
    ]);
  });

  it('имени нет в списке — отказ называет верные', async () => {
    expect(await issuesOf({ ownerApp: 'openschool' })).toEqual([
      {
        path: 'ownerApp',
        message:
          'Нужно одно из значений: polis, open-users, open-school, u7-dev',
      },
    ]);
    stand.expectNothingWritten();
  });

  it('хозяин или причина не названы, причина плохая — INPUT_VALIDATION', async () => {
    for (const ownerApp of [undefined, null, '']) {
      expect(await issuesOf({ ownerApp })).toMatchObject([
        { path: 'ownerApp' },
      ]);
    }
    for (const { extra, issue } of REJECTED_DECISIONS) {
      expect(await issuesOf(extra)).toEqual([issue]);
    }
    const res = await uc.handle(withoutBasis(VALID), as(VERA), TEST_TRACE);
    expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
      BASIS_MISSING,
    ]);
    stand.expectNothingWritten();
  });

  it('хозяин уже этот — POLIS_OWNER_APP_SAME, ничего не записано', async () => {
    const polis = stand.repo.restoredOrThrow(POLIS);
    const first = { ownerApp: 'open-school', basis: 'ведём в ней' };
    expectOk(polis.setOwnerApp(first, VERA, T1));
    stand.repo.seed(polis.snapshot());

    expectErr(await act(), 'POLIS_OWNER_APP_SAME');

    stand.expectNothingWritten();
  });

  it('нет полиса — POLIS_NOT_FOUND; не человек — UNAUTHORIZED', async () => {
    const polisId = testUuid('missing');
    const missing = expectErr(await act({ polisId }), 'POLIS_NOT_FOUND');
    expect(missing.payload).toEqual({ polisId });
    const from = { kind: 'job', module: 'labor', name: 'recordWork' } as const;
    for (const caller of [new GuestCaller(), new SystemCaller(from)]) {
      expectErr(await uc.handle(VALID, caller, TEST_TRACE), 'UNAUTHORIZED');
    }
    stand.expectNothingWritten();
  });
});
