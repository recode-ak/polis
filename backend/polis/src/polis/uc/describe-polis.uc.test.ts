import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { DescribePolisUc } from './describe-polis.uc';
import { as, LEADER, POLIS, PolisUcStand, T1 } from './polis-uc.fixture';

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
  it('описание записано: автор — вызывающий, день — часы; событие', async () => {
    stand.seed();

    expect(expectOk(await describePolis())).toEqual({});

    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.details().description?.text).toBe(VALID.description);
    expect(stand.ctx.published).toMatchObject([
      {
        name: 'polis.polis.described',
        payload: { no: 2, at: T1, by: LEADER, description: VALID.description },
      },
    ]);
  });

  it('плохое описание — INPUT_VALIDATION', async () => {
    stand.seed();
    const rejected = [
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

  it('описание то же — POLIS_DESCRIPTION_SAME, второй записи нет', async () => {
    stand.seed();
    expectOk(await describePolis());
    expectErr(await describePolis(), 'POLIS_DESCRIPTION_SAME');
    expect(stand.repo.saved).toHaveLength(1);
  });
});
