import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { as, LEADER, POLIS, PolisUcStand, T1, VERA } from './polis-uc.fixture';
import { RenamePolisUc } from './rename-polis.uc';

let stand: PolisUcStand;
let uc: RenamePolisUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new RenamePolisUc(stand.deps, stand.module);
});

const rename = (by = LEADER, input = {}) =>
  uc.handle({ polisId: POLIS, name: 'u7', ...input }, as(by), TEST_TRACE);

/** Другая компания: называлась `мастерская`, теперь — `цех`. */
function seedOther() {
  const other = stand.seed('мастерская', testUuid('other'));
  expectOk(other.rename('цех', LEADER, T1));
  stand.repo.seed(other.snapshot());
}

describe('RenamePolisUc', () => {
  it('имя новое: автор — вызывающий, день — часы; события нет', async () => {
    stand.seed();

    expect(expectOk(await rename())).toEqual({});

    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.history().at(-1)).toEqual({
      no: 2,
      kind: 'renamed',
      at: T1,
      by: LEADER,
      text: 'u7',
    });
    expect(stand.ctx.published).toEqual([]);
  });

  it('свой день или автор, плохое имя — INPUT_VALIDATION', async () => {
    stand.seed();
    const rejected = [
      { at: 0 },
      { by: VERA },
      { name: '   ' },
      { name: 'u7\n  2  чужая строка' },
    ];
    for (const input of rejected) {
      expectErr(await rename(LEADER, input), 'INPUT_VALIDATION');
    }
    stand.expectNothingWritten();
  });

  it('нет компании — POLIS_NOT_FOUND', async () => {
    const polisId = testUuid('missing');
    const res = await rename(LEADER, { polisId });
    expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({ polisId });
    stand.expectNothingWritten();
  });

  it('не руководитель, хоть и член с голосом, — ACCESS_DENIED', async () => {
    stand.seedWithVera(true);
    expectErr(await rename(VERA), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('имя у другой компании сейчас или было раньше — POLIS_NAME_TAKEN', async () => {
    stand.seed();
    seedOther();
    for (const name of ['Цех', 'Мастерская']) {
      const res = await rename(LEADER, { name });
      expect(expectErr(res, 'POLIS_NAME_TAKEN').payload).toEqual({ name });
    }
    stand.expectNothingWritten();
  });

  it('своё прежнее имя вернуть можно', async () => {
    stand.seed();
    seedOther();
    expectOk(await rename());
    expectOk(await rename(LEADER, { name: 'u7-dev' }));
    expect(stand.repo.restoredOrThrow(POLIS).details().name).toBe('u7-dev');
  });

  it('имя то же — POLIS_NAME_SAME', async () => {
    stand.seed();
    const res = await rename(LEADER, { name: ' u7-dev ' });
    expectErr(res, 'POLIS_NAME_SAME');
    stand.expectNothingWritten();
  });
});
