import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { ChangeLeaderUc } from './change-leader.uc';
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

let stand: PolisUcStand;
let uc: ChangeLeaderUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new ChangeLeaderUc(stand.deps, stand.module);
  stand.seedOrganized();
});

const VALID = { polisId: POLIS, personId: MARAT, basis: 'так решили' };

/** Прочим основаниям перенос строки не подходит, этому — подходит. */
const HAS_LINES = /\n/;
const TOO_LONG = {
  extra: { basis: 'я'.repeat(4001) },
  issue: {
    path: 'basis',
    message: 'Слишком длинно: можно до 4000 знаков',
  },
};

const act = (by = VERA, input = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('ChangeLeaderUc', () => {
  it('руководитель сменён: автор — вызывающий, день — часы; событие', async () => {
    expect(expectOk(await act())).toEqual({});

    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.history().at(-1)).toMatchObject({
      kind: 'leaderChanged',
      at: T1,
      by: VERA,
      personId: MARAT,
      text: 'так решили',
    });
    expect(stand.ctx.published.map((e) => e.name)).toEqual([
      'polis.polis.leaderChanged',
    ]);
  });

  it('причина — текст в несколько строк, до 4000 знаков', async () => {
    const head = 'Решили на собрании.\n\nПротокол — example.org/24\n';
    const basis = head + 'я'.repeat(4000 - head.length);
    expectOk(await act(VERA, { basis }));
    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.history().at(-1)?.text).toBe(basis);
  });

  it('плохая причина — INPUT_VALIDATION', async () => {
    for (const { extra, issue } of [
      ...REJECTED_DECISIONS.filter(
        ({ extra }) => !HAS_LINES.test(`${extra.basis}`),
      ),
      TOO_LONG,
    ]) {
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
    ['нынешний руководитель', LEADER, 'POLIS_LEADER_SAME'],
    ['не организатор', OLEG, 'POLIS_ORGANIZER_ABSENT'],
    ['организатор без голоса', VERA, 'POLIS_LEADER_NEEDS_VOICE'],
  ] as const)('%s — отказ с причиной', async (_, personId, code) => {
    expectErr(await act(VERA, { personId }), code);
    stand.expectNothingWritten();
  });
});
