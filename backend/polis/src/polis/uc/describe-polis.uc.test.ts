import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { DescribePolisUc } from './describe-polis.uc';
import { as, LEADER, POLIS, PolisUcStand, T1, VERA } from './polis-uc.fixture';

let stand: PolisUcStand;
let uc: DescribePolisUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new DescribePolisUc(stand.deps, stand.module);
});

const VALID = { polisId: POLIS, description: 'Приложения.\nЖивём как полис' };

const describePolis = (by = LEADER, input = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('DescribePolisUc', () => {
  it('описание новое, день — часы; ни записи истории, ни события', async () => {
    stand.seed();

    expect(expectOk(await describePolis())).toEqual({});

    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.details().description).toBe(VALID.description);
    expect(polis.snapshot().updatedAt).toBe(T1);
    expect(polis.history()).toHaveLength(1);
    expect(stand.ctx.published).toEqual([]);
  });

  it('свой день или автор, плохое описание — INPUT_VALIDATION', async () => {
    stand.seed();
    const rejected = [
      { at: 0 },
      { by: VERA },
      { description: '   ' },
      { description: 'Приложения\u001b[1A' },
    ];
    for (const input of rejected) {
      expectErr(await describePolis(LEADER, input), 'INPUT_VALIDATION');
    }
    stand.expectNothingWritten();
  });

  it('нет компании — POLIS_NOT_FOUND', async () => {
    const polisId = testUuid('missing');
    const res = await describePolis(LEADER, { polisId });
    expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({ polisId });
    stand.expectNothingWritten();
  });

  it('не руководитель, хоть и член с голосом, — ACCESS_DENIED', async () => {
    stand.seedWithVera(true);
    expectErr(await describePolis(VERA), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('описание то же — POLIS_DESCRIPTION_SAME, второй записи нет', async () => {
    stand.seed();
    expectOk(await describePolis());
    expectErr(await describePolis(), 'POLIS_DESCRIPTION_SAME');
    expect(stand.repo.saved).toHaveLength(1);
  });
});
