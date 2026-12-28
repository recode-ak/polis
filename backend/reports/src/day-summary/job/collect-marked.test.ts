import { beforeEach, describe, expect, it } from 'bun:test';
import { ok } from 'dmg-core';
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
    'О79: «%s» — итог словами приложения, модель не звали, помехи нет и выше',
    async (mark) => {
      await stand.mark(SITE, mark);
      stand.work('чек', PAY, DAWN + HOUR, 'Нет доступа');
      stand.report('урок', TODAY, DAWN + 2 * HOUR);
      await collect();
      expect(stand.asked).toEqual([]);
      const [[site], [company]] = [stand.of(SITE), stand.of(COMPANY)];
      expect(site).toMatchObject({
        ...{ made: 'app', words: { text: 'урок', blockers: [] } },
        entered: [{ kind: 'report', id: testUuid('урок') }],
        standing: { accepted: 3, total: 5 },
      });
      expect(company?.words.text).toContain('урок');
      expect(company?.words.blockers).toEqual([]);
      expect(made(PAY)).toEqual([]);
    },
  );

  it('О80, О81: не прислали — «Данных нет», компании итога нет, а день собран', async () => {
    await stand.mark(SITE);
    stand.work('чек', PAY, DAWN + HOUR);
    await collect();
    expect(stand.repo.saved).toHaveLength(1);
    expect(stand.of(SITE)[0]).toMatchObject({
      ...{ made: 'none', words: { text: 'Данных нет' }, entered: [] },
    });
    expect(stand.of(SITE)[0]?.model).toBeUndefined();
    expect([stand.asked, stand.upTo()]).toEqual([[], END]);
  });

  it('О80: закрыты проект и цель — итога нет', async () => {
    const at = stand.polises.findIndex(({ polisId }) => polisId === SITE);
    const [site] = stand.polises.splice(at, 1);
    if (!site) throw new Error('проекта нет');
    const closed = { basis: 'Окончен', at: DAWN };
    stand.polises.push({ ...site, closed });
    const pay = stand.deals.findIndex(({ projectId }) => projectId === PAY);
    const [deal] = stand.deals.splice(pay, 1);
    if (!deal) throw new Error('цели нет');
    stand.deals.push({ ...deal, closed: true });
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
    stand.deals.push({ ...deal, stages: [] });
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
    stand.deals.push({ ...deal, stages: [] });
    stand.work('чек', lesson, DAWN + HOUR);
    await collect();
    expect([made(FLOW), made(lesson), made(NESTED)]).toEqual([[], [], []]);
    expect(made(COMPANY)).toEqual(['none']);
    expect(stand.upTo(NESTED)).toBe(END);
  });

  it('пометили, пока цель ждала модель, — о проекте её уже не зовут', async () => {
    stand.work('чек', REFUND, DAWN + HOUR);
    stand.work('возврат', REFUND, DAWN + 2 * HOUR);
    stand.work('касса', PAY, DAWN + 3 * HOUR);
    stand.answer = async (name) => {
      if (name === 'Возврат') await stand.mark(SITE);
      return ok({ text: name, people: [], drop: [] });
    };
    await collect();
    expect(stand.asked.map(({ name }) => name)).toEqual(['Возврат']);
    expect([made(PAY), made(SITE), made(COMPANY)]).toEqual([[], ['none'], []]);
  });

  /** Шесть целей проекта; о каждой спросят модель. */
  const sixGoals = () =>
    Array.from({ length: 6 }, (_, i) => {
      const goalId = testUuid(`урок-${i}`);
      const deal = { projectId: goalId, name: `Урок ${i}`, polisId: SITE };
      stand.deals.push({ ...deal, stages: [] });
      stand.work(`тайное-${i}-а`, goalId, DAWN + HOUR, `Помеха ${i}`);
      stand.work(`тайное-${i}-б`, goalId, DAWN + 2 * HOUR);
      return goalId;
    });
  /** Второй проект компании, с одной работой: есть что сводить. */
  const shop = () => {
    const polisId = testUuid('shop');
    const about = { polisId, name: 'Витрина', kind: 'project' };
    stand.polises.push({ ...about, parentId: COMPANY });
    const deal = { projectId: testUuid('order'), name: 'Заказ', polisId };
    stand.deals.push({ ...deal, stages: [] });
    stand.work('заказ', deal.projectId, DAWN + HOUR);
  };
  /** Пометить, пока модель отвечает об этом месте. */
  const markDuring = (asked: string, place: string) => {
    const { answer } = stand;
    stand.answer = async (name) => {
      const said = await answer(name);
      if (name === asked) await stand.mark(place, 'sensitive');
      return said;
    };
  };
  const names = () => stand.asked.map(({ name }) => name);
  const sentAll = () => stand.asked.map(({ text }) => text).join();

  it('О90: пометили шестую цель, пока отвечали о первых четырёх, — модели её не отдали', async () => {
    const goals = sixGoals();
    markDuring('Урок 0', goals[5] ?? '');
    await collect();
    const lessons = names().filter((name) => name.startsWith('Урок'));
    expect(lessons).toEqual([0, 1, 2, 3, 4].map((i) => `Урок ${i}`));
    expect(sentAll()).not.toContain('тайное-5');
    expect(goals.map((id) => made(id)[0])).toEqual([
      ...Array(5).fill('model'),
      'none',
    ]);
  });

  it('О90: пометили саму цель, пока о ней отвечали, — ответа нет ни в ней, ни выше', async () => {
    const goals = sixGoals();
    markDuring('Урок 1', goals[1] ?? '');
    await collect();
    expect(made(goals[1] ?? '')).toEqual(['none']);
    expect(names().filter((name) => name === 'Урок 1')).toHaveLength(1);
    const above = stand.asked.filter(({ name }) => !name.startsWith('Урок'));
    expect(above.map(({ text }) => text).join()).not.toMatch(/Урок 1|тайное-1/);
    expect(stand.of(COMPANY)[0]?.entered).toHaveLength(10);
  });

  it('О90: метка на проекте — дальше о его целях не спрашивают и ответов не пишут', async () => {
    const goals = sixGoals();
    markDuring('Урок 0', SITE);
    await collect();
    expect(names()).toEqual([0, 1, 2, 3].map((i) => `Урок ${i}`));
    expect(goals.flatMap(made)).toEqual([]);
    expect([made(SITE), made(COMPANY)]).toEqual([['none'], []]);
  });

  it('О90: модель промолчала, а место тем временем пометили — ждать её незачем', async () => {
    const [first = ''] = sixGoals();
    stand.silentAbout('Урок 0');
    markDuring('Урок 0', first);
    await collect();
    expect([made(first), stand.upTo()]).toEqual([['none'], END]);
  });

  it('О90: пометили проект, пока отвечали о компании, — компанию собрали заново, без него', async () => {
    sixGoals();
    shop();
    markDuring('Мастерская', SITE);
    await collect();
    const [company, ...more] = stand.of(COMPANY);
    expect([company?.made, more]).toEqual(['record', []]);
    expect(company?.entered).toEqual([{ kind: 'work', id: testUuid('заказ') }]);
    expect(company?.words.blockers).toEqual([]);
    // Итог проекта записан раньше метки: он остаётся.
    expect(made(SITE)).toEqual(['model']);
  });

  it('О89: собрали и пометили, компания ждала до следующего прогона — прежнего итога в посылке нет', async () => {
    sixGoals();
    shop();
    const { answer } = stand;
    stand.silentAbout('Мастерская');
    await collect();
    expect([made(SITE), made(COMPANY)]).toEqual([['model'], []]);
    await stand.mark(SITE);
    stand.answer = answer;
    stand.asked.length = 0;
    await collect(END + HOUR);
    expect(sentAll()).toBe('');
    expect([made(SITE), made(COMPANY)]).toEqual([['model'], ['record']]);
    expect(stand.upTo()).toBe(END);
  });

  it('О88: сняли — прежнее «Данных нет» на месте, следующий итог обычный', async () => {
    await stand.mark(SITE);
    stand.work('чек', PAY, DAWN + HOUR);
    await collect();
    await stand.mark(SITE, null);
    stand.work('касса', PAY, END + HOUR);
    await collect(END + DAY);
    expect(made(SITE)).toEqual(['none', 'record']);
    expect(stand.of(SITE)[1]?.entered).toEqual([
      { kind: 'work', id: testUuid('касса') },
    ]);
  });
});
