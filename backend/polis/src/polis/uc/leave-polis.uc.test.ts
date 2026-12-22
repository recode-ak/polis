import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { LeavePolisUc } from './leave-polis.uc';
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
let uc: LeavePolisUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new LeavePolisUc(stand.deps, stand.module);
});

const leave = (by = VERA, input = {}) =>
  uc.handle({ polisId: POLIS, ...input }, as(by), TEST_TRACE);

function expectNothingWritten() {
  expect(stand.repo.saved).toEqual([]);
  expect(stand.ctx.published).toEqual([]);
}

describe('LeavePolisUc', () => {
  it('человек вышел: автор — вызывающий, день — часы; событие', async () => {
    stand.seedWithVera(false);

    expect(expectOk(await leave(VERA, { basis: 'переезд' }))).toEqual({});

    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.history().at(-1)).toMatchObject({
      kind: 'left',
      at: T1,
      by: VERA,
      personId: VERA,
      text: 'переезд',
    });
    expect(stand.ctx.published.map((e) => e.name)).toEqual([
      'polis.polis.memberLeft',
    ]);
  });

  it('свой день или автор, плохое основание — INPUT_VALIDATION', async () => {
    stand.seedWithVera(false);
    for (const input of REJECTED_DECISIONS) {
      expectErr(await leave(VERA, input), 'INPUT_VALIDATION');
    }
    expectNothingWritten();
  });

  it('нет компании — POLIS_NOT_FOUND', async () => {
    const polisId = testUuid('missing');
    const res = await leave(VERA, { polisId });
    expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({ polisId });
    expectNothingWritten();
  });

  it('чужой personId — INPUT_VALIDATION: выйти можно только самому', async () => {
    stand.seedWithVera(false);
    const res = await leave(LEADER, { personId: VERA });
    expectErr(res, 'INPUT_VALIDATION');
    expectNothingWritten();
  });

  it('не член — ACCESS_DENIED', async () => {
    stand.seed();
    expectErr(await leave(), 'ACCESS_DENIED');
    expectNothingWritten();
  });

  it('руководитель — POLIS_LEADER_CANNOT_LEAVE', async () => {
    stand.seed();
    expectErr(await leave(LEADER), 'POLIS_LEADER_CANNOT_LEAVE');
    expectNothingWritten();
  });
});
