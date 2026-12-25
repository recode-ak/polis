import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { as, LEADER, POLIS, PolisUcStand, T1 } from './polis-uc.fixture';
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
  it('имя новое: автор — вызывающий, день — часы; событие', async () => {
    stand.seed();

    expect(expectOk(await rename())).toEqual({});

    const polis = stand.repo.restoredOrThrow(POLIS);
    expect(polis.details().name).toBe('u7');
    expect(stand.ctx.published).toMatchObject([
      {
        name: 'polis.polis.renamed',
        payload: { no: 2, at: T1, by: LEADER, name: 'u7' },
      },
    ]);
  });

  it('плохое имя — INPUT_VALIDATION', async () => {
    stand.seed();
    const rejected = [{ name: '   ' }, { name: 'u7\n  2  чужая строка' }];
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

  it('имя у другой компании сейчас или было раньше — POLIS_NAME_TAKEN', async () => {
    stand.seed();
    seedOther();
    for (const name of ['Цех', 'Мастерская']) {
      const res = await rename(LEADER, { name });
      expect(expectErr(res, 'POLIS_NAME_TAKEN').payload).toEqual({ name });
    }
    stand.expectNothingWritten();
  });

  it('вложенному мешают имена у того же родителя, а не у компании и не у другого', async () => {
    stand.seed();
    stand.seed('gis-expert', testUuid('gis'));
    stand.seedInside('школа');
    const sibling = stand.seedInside('дизайн');
    expectOk(sibling.rename('отдел дизайна', LEADER, T1));
    stand.repo.seed(sibling.snapshot());
    const gis = { polisId: testUuid('gis'), name: 'gis-expert' };
    stand.seedInside('бухгалтерия', 'department', gis);

    const school = (name: string) =>
      rename(LEADER, { polisId: testUuid('школа'), name });
    for (const name of ['Отдел дизайна', 'дизайн']) {
      expectErr(await school(name), 'POLIS_NAME_TAKEN');
    }
    stand.expectNothingWritten();
    for (const name of ['u7-dev', 'бухгалтерия']) {
      expectOk(await school(name));
    }
  });

  it('компании имя вложенного не мешает', async () => {
    stand.seed();
    stand.seedInside('u7');
    expectOk(await rename());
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
