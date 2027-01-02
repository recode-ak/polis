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
  VERA,
} from './day-summary-job.fixture';

const END = DAWN + DAY;
const TODAY = '2027-01-11';
/** Проект во вложенной компании. */
const FLOW = testUuid('flow');

let stand: DaySummaryJobStand;
beforeEach(() => {
  stand = new DaySummaryJobStand();
  for (const id of [COMPANY, NESTED]) stand.collectedUpTo(DAWN, id);
});
const collect = async (at = END) => expectOk(await stand.run(at));
const made = (place: string) => stand.of(place).map((row) => row.made);

describe('CollectDaySummariesJob — помеченное', () => {
  it.each(['auto', 'sensitive'] as const)(
    'О79: «%s» — итог словами приложения, помехи нет и выше',
    async (mark) => {
      await stand.mark(SITE, mark);
      stand.work('чек', PAY, DAWN + HOUR, 'Нет доступа');
      stand.report('урок', TODAY, DAWN + 2 * HOUR);
      await collect();
      const [[site], [company]] = [stand.of(SITE), stand.of(COMPANY)];
      expect(site).toMatchObject({
        ...{ made: 'app', words: { text: 'урок', blockers: [] } },
        entered: [{ kind: 'report', id: testUuid('урок') }],
        standing: { accepted: 3, total: 5 },
      });
      expect(site?.deeds).toBeUndefined();
      const row = company?.deeds?.projects?.[0];
      expect(row).toMatchObject({ polisId: SITE, brief: 'урок' });
      expect(JSON.stringify(company)).not.toMatch(/чек|blockers|Нет доступа/);
      expect(made(PAY)).toEqual([]);
    },
  );

  it('О80, О81: не прислали — «Данных нет», компании итога нет, а день собран', async () => {
    await stand.mark(SITE);
    stand.work('чек', PAY, DAWN + HOUR);
    await collect();
    expect(made(COMPANY)).toEqual([]);
    const [site, ...more] = stand.repo.saved;
    expect(site).toMatchObject({ polisId: SITE, made: 'none', entered: [] });
    expect([site?.words, site?.deeds, more]).toEqual([
      ...[undefined, undefined, []],
    ]);
    expect(stand.upTo()).toBe(END);
  });

  it('О80: закрыты проект и цель — итога нет', async () => {
    const at = stand.polises.findIndex(({ polisId }) => polisId === SITE);
    const [site] = stand.polises.splice(at, 1);
    if (!site) throw new Error('проекта нет');
    const closed = { basis: 'Окончен', at: DAWN };
    stand.polises.push({ ...site, closed });
    for (const id of [SITE_DEAL, PAY]) {
      stand.steps.set(id, { closed: { at: DAWN - 1, by: VERA } });
    }
    for (const id of [SITE, PAY, REFUND]) await stand.mark(id);
    await collect();
    // Открытой осталась одна вложенная цель.
    expect(stand.repo.saved.map(({ goalId }) => goalId)).toEqual([REFUND]);
  });

  it('О80: закрыт полис, а дела у него нет — «Данных нет» ему не пишем', async () => {
    const closed = { basis: 'Распустили', at: DAWN };
    for (const [name, about] of [
      ['Набор', { closed }],
      ['Поддержка', {}],
    ] as const) {
      const polisId = testUuid(name);
      const kind = 'department';
      stand.polises.push({
        ...{ polisId, name, kind, parentId: COMPANY },
        ...about,
      });
      await stand.mark(polisId);
    }
    await collect();
    expect(stand.repo.saved.map(({ polisId }) => polisId)).toEqual([
      testUuid('Поддержка'),
    ]);
  });

  it.each([
    ['на компании тремя полисами выше', COMPANY],
    ['на деле, чей полис прямо над ней,', SITE_DEAL],
  ])('О84: метка %s действует и во вложенной', async (_, marked) => {
    // Компания → отдел → проект → вложенная компания → поток.
    const [dep, site] = [testUuid('dep'), stand.polises[1]];
    if (!site) throw new Error('проекта нет');
    const about = { polisId: dep, name: 'Отдел', kind: 'department' };
    stand.polises.push({ ...about, parentId: COMPANY });
    stand.polises.splice(1, 1, { ...site, parentId: dep });
    const at = stand.polises.findIndex(({ polisId }) => polisId === NESTED);
    const nested = { polisId: NESTED, name: 'Школа', kind: 'company' };
    const flow = { polisId: FLOW, name: 'Поток', kind: 'project' };
    stand.polises.splice(at, 1, { ...nested, parentId: SITE });
    stand.polises.push({ ...flow, parentId: NESTED });
    const lesson = testUuid('lesson');
    const deal = { projectId: lesson, name: 'Урок', polisId: FLOW };
    stand.deals.push({ ...deal });
    stand.work('чек', lesson, DAWN + HOUR);
    await stand.mark(marked);
    await collect();
    expect([made(lesson), made(FLOW), made(NESTED)]).toEqual([[], [], []]);
  });

  it('О84: метка над вложенной компанией действует и в ней; «Данных нет» — не у неё', async () => {
    const flow = { polisId: FLOW, name: 'Поток', kind: 'project' };
    stand.polises.push({ ...flow, parentId: NESTED });
    await stand.mark(COMPANY);
    const lesson = testUuid('lesson');
    const deal = { projectId: lesson, name: 'Урок', polisId: FLOW };
    stand.deals.push({ ...deal });
    stand.work('чек', lesson, DAWN + HOUR);
    await collect();
    expect([made(FLOW), made(lesson), made(NESTED)]).toEqual([[], [], []]);
    expect(made(COMPANY)).toEqual(['none']);
    expect(stand.upTo(NESTED)).toBe(END);
  });

  it('помечена цель над вложенной компанией — за неё вложенная итога не пишет', async () => {
    const at = stand.polises.findIndex(({ polisId }) => polisId === NESTED);
    const nested = { polisId: NESTED, name: 'Школа', kind: 'company' };
    stand.polises.splice(at, 1, { ...nested, parentId: SITE });
    stand.collectedUpTo(END, COMPANY);
    await stand.mark(PAY);
    await collect();
    expect([stand.repo.saved, stand.upTo(NESTED)]).toEqual([[], END]);
  });

  /** Второй проект компании, с одной работой: есть что показать и без «Сайта». */
  const shop = () => {
    const polisId = testUuid('shop');
    const about = { polisId, name: 'Витрина', kind: 'project' };
    stand.polises.push({ ...about, parentId: COMPANY });
    const deal = { projectId: testUuid('order'), name: 'Заказ', polisId };
    stand.deals.push({ ...deal });
    stand.work('заказ', deal.projectId, DAWN + HOUR);
    return polisId;
  };
  const rowsOfCompany = () => stand.of(COMPANY)[0]?.deeds?.projects;

  it.each([
    ['цель', PAY, [[], ['none'], ['deeds']]],
    ['проект', SITE, [[], [], ['none']]],
  ] as const)(
    'О90: пометили %s, пока спрашивали соседей, — метка уже действует',
    async (_, place, expected) => {
      const shopId = shop();
      stand.work('тайное', PAY, DAWN + HOUR, 'Помеха');
      stand.work('сверка', REFUND, DAWN + HOUR);
      stand.whileReading(() => stand.mark(place, 'sensitive'));
      await collect();
      expect([REFUND, PAY, SITE].map(made)).toEqual(
        expected.map((one) => [...one]),
      );
      expect(JSON.stringify(stand.repo.saved)).not.toMatch(/тайное|Помеха/);
      const [site, other] = rowsOfCompany() ?? [];
      expect(other?.polisId).toBe(shopId);
      // О помеченном без присланного — одно имя.
      if (place === SITE) expect(site).toEqual({ polisId: SITE });
      else expect(site).toMatchObject({ polisId: SITE, goalsTotal: 1 });
    },
  );

  it('О89: собрали и пометили, а компания не записалась, — в следующем прогоне в её итоге от него одно имя', async () => {
    const shopId = shop();
    stand.work('чек', PAY, DAWN + HOUR, 'Помеха');
    const fix = stand.breakSaves(COMPANY);
    await collect();
    expect([made(SITE), made(COMPANY)]).toEqual([['deeds'], []]);
    await stand.mark(SITE);
    fix();
    await collect(END + HOUR);
    expect([made(SITE), made(COMPANY)]).toEqual([['deeds'], ['deeds']]);
    expect(rowsOfCompany()).toMatchObject([
      ...[{ polisId: SITE }, { polisId: shopId }],
    ]);
    expect(rowsOfCompany()?.[0]).toEqual({ polisId: SITE });
    expect(stand.of(COMPANY)[0]?.entered).toEqual([
      { kind: 'work', id: testUuid('заказ') },
    ]);
    expect(stand.upTo()).toBe(END);
  });

  it('О88: сняли — прежнее «Данных нет» на месте, следующий итог обычный', async () => {
    await stand.mark(SITE);
    stand.work('чек', PAY, DAWN + HOUR);
    await collect();
    await stand.mark(SITE, null);
    stand.work('касса', PAY, END + HOUR);
    await collect(END + DAY);
    expect(made(SITE)).toEqual(['none', 'deeds']);
    expect(stand.of(SITE)[1]?.entered).toEqual([
      { kind: 'work', id: testUuid('касса') },
    ]);
  });
});
