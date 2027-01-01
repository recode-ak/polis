import { beforeEach, describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import {
  COMPANY,
  DAWN,
  DAY,
  DaySummaryJobStand,
  HOUR,
  NESTED,
  PAY,
  REFUND,
  SITE,
  SITE_DEAL,
} from './day-summary-job.fixture';

// Цель ушла из полиса в тот же день, когда приложение о ней рассказало.

const TODAY = '2027-01-11';
const TEXTS = testUuid('texts');
/** Полис, куда ушла «Оплата»: чужой ей или её собственный. */
const NEW = testUuid('new');

let stand: DaySummaryJobStand;
beforeEach(() => {
  stand = new DaySummaryJobStand();
  stand.collectedUpTo(DAWN);
  stand.deals.push({
    ...{ projectId: TEXTS, name: 'Тексты', polisId: SITE },
  });
  tell('об оплате', 60, PAY);
  tell('о текстах', 30, TEXTS);
});

const tell = (name: string, minutes: number, goalId?: string) =>
  stand.report(name, TODAY, DAWN + HOUR, { goalId, minutes });
const change = (projectId: string, to: object) => {
  const deal = stand.deals.find((one) => one.projectId === projectId);
  Object.assign(deal ?? {}, to);
};
const handOver = () => {
  const polis = { polisId: NEW, name: 'Касса', kind: 'project' };
  stand.polises.push({ ...polis, parentId: COMPANY });
  change(PAY, { polisId: NEW });
};
const becomeProject = () => {
  const polis = { polisId: NEW, name: 'Оплата', kind: 'project' };
  stand.polises.push({ ...polis, parentId: SITE });
  change(PAY, { polisId: NEW, ownPolisId: NEW });
};
const collect = async () => expectOk(await stand.run(DAWN + DAY));
const minutes = () =>
  [SITE, COMPANY].map((place) => stand.of(place)[0]?.minutes);
const entered = (place: string) =>
  stand
    .of(place)[0]
    ?.entered.map(({ id }) => id)
    .toSorted();
const uuids = (...names: string[]) => names.map(testUuid).toSorted();

describe.each([
  ['передали', handOver],
  ['стала проектом', becomeProject],
])('CollectDaySummariesJob — цель с общим отчётом %s', (_, leave) => {
  describe.each([false, true])('полис помечен: %p', (marked) => {
    beforeEach(async () => {
      leave();
      if (marked) await stand.mark(SITE);
    });

    it('О105: соседняя цель вошла, минуты — 60 и 30, один раз', async () => {
      await collect();
      const [site] = stand.of(SITE);
      expect(site?.made).toBe(marked ? 'app' : 'deeds');
      expect(site?.alone).toBeUndefined();
      expect(entered(SITE)).toEqual(uuids('об оплате', 'о текстах'));
      expect(minutes()).toEqual([90, 90]);
      const { id = '' } =
        expectOk(await stand.list({ polisId: SITE, from: TODAY, to: TODAY }))
          .summaries[0] ?? {};
      expect(expectOk(await stand.entries(id)).missed).toEqual([]);
    });

    it('О106: рассказ о самом полисе на 90 покрывает и ушедшую', async () => {
      tell('о сайте', 90);
      await collect();
      expect(stand.of(SITE)[0]?.words?.text).toBe('о сайте');
      expect(entered(SITE)).toEqual(uuids('о сайте', 'об оплате', 'о текстах'));
      expect(stand.of(NEW)).toEqual([]);
      expect(minutes()).toEqual([90, 90]);
    });
  });
});

describe('CollectDaySummariesJob — чей теперь отчёт', () => {
  it('О107: цель стала проектом — отчёт о ней и есть его итог, с вложенными', async () => {
    becomeProject();
    // Вложенная осталась в полисе над ним.
    tell('о возврате', 20, REFUND);
    await collect();
    const [own] = stand.of(NEW);
    expect(own).toMatchObject({ made: 'app', alone: true, minutes: 60 });
    expect(own?.words?.text).toBe('об оплате');
    expect(entered(NEW)).toEqual(uuids('об оплате', 'о возврате'));
    expect(minutes()).toEqual([90, 90]);
  });

  it('О107: метка ушла с целью в её полис — там рассказ, а не «Данных нет»', async () => {
    becomeProject();
    await stand.mark(NEW);
    await collect();
    expect(stand.of(NEW)[0]?.words?.text).toBe('об оплате');
  });

  it('О108: ушедшая — темой под своим именем, оставшаяся — строкой', async () => {
    handOver();
    await collect();
    const deeds = stand.of(SITE)[0]?.deeds;
    expect(deeds?.topics).toMatchObject([
      { topic: 'Оплата', text: 'об оплате' },
    ]);
    expect(deeds?.goals).toMatchObject([{ goalId: TEXTS, brief: 'о текстах' }]);
  });

  it('О108: ушла из компании, больше ничего не было — слова темой, но не рассказ о полисе', async () => {
    const day = '2027-01-12';
    const at = DAWN + DAY + HOUR;
    stand.report('об уроке', day, at, { goalId: testUuid('far'), minutes: 45 });
    await collect();
    expectOk(await stand.run(DAWN + 2 * DAY));
    const [, site] = stand.of(SITE);
    expect(site).toMatchObject({
      ...{ made: 'deeds', minutes: 45 },
      deeds: { topics: [{ text: 'об уроке' }] },
    });
    expect(site?.alone).toBeUndefined();
  });

  it('отчёт к проекту с его же делом в goalId — рассказ о проекте', async () => {
    tell('о сайте', 90, SITE_DEAL);
    await collect();
    expect(stand.of(SITE)[0]).toMatchObject({ alone: true, minutes: 90 });
  });

  it('то же о компании, чьё дело — полисом выше: рассказ о ней самой', async () => {
    stand.collectedUpTo(DAWN, NESTED);
    const deal = testUuid('дело школы');
    const about = { projectId: deal, name: 'Школа', polisId: COMPANY };
    stand.deals.push({ ...about, ownPolisId: NESTED });
    const said = { polisId: NESTED, goalId: deal };
    stand.report('о школе', '2027-01-11', DAWN + HOUR, said);
    await collect();
    expect(stand.of(NESTED)).toMatchObject([
      { made: 'app', words: { text: 'о школе' } },
    ]);
  });
});
