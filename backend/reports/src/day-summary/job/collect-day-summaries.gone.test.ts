import { beforeEach, describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import {
  COMPANY,
  DAWN,
  DAY,
  DaySummaryJobStand,
  HOUR,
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
    ...{ projectId: TEXTS, name: 'Тексты', polisId: SITE, stages: [] },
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
      expect(site?.made).toBe(marked ? 'list' : 'model');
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
      expect(stand.of(SITE)[0]?.words.text).toBe('о сайте');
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
    expect(own?.words.text).toBe('об оплате');
    expect(entered(NEW)).toEqual(uuids('об оплате', 'о возврате'));
    expect(minutes()).toEqual([90, 90]);
  });

  it('О107: метка ушла с целью в её полис — там рассказ, а не «Данных нет»', async () => {
    becomeProject();
    await stand.mark(NEW);
    await collect();
    expect(stand.of(NEW)[0]?.words.text).toBe('об оплате');
  });

  it('О108: модели ушедшая — среди готового внутри, под своим именем', async () => {
    handOver();
    await collect();
    const { inside } = JSON.parse(stand.asked[0]?.text ?? '');
    const texts = { name: 'Тексты', text: 'о текстах', people: [] };
    const gone = { name: 'Оплата', text: 'об оплате', people: [] };
    expect(inside).toEqual([gone, texts]);
  });

  it('О108: ушла из компании, больше ничего не было — слова как есть, но не рассказ о полисе', async () => {
    const day = '2027-01-12';
    const at = DAWN + DAY + HOUR;
    stand.report('об уроке', day, at, { goalId: testUuid('far'), minutes: 45 });
    await collect();
    expectOk(await stand.run(DAWN + 2 * DAY));
    const [, site] = stand.of(SITE);
    expect(site).toMatchObject({ made: 'app', minutes: 45 });
    expect(site?.words).toMatchObject({ text: 'об уроке' });
    expect(site?.alone).toBeUndefined();
  });

  it('отчёт к проекту с его же делом в goalId — рассказ о проекте', async () => {
    tell('о сайте', 90, SITE_DEAL);
    await collect();
    expect(stand.of(SITE)[0]).toMatchObject({ alone: true, minutes: 90 });
  });
});
