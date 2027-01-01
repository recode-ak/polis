import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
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
  VERA,
} from '../job/day-summary-job.fixture';

const END = DAWN + DAY;
const TODAY = '2027-01-11';
const WEEK = { from: '2027-01-08', to: '2027-01-14' };
/** Другой проект компании. */
const SHOP = testUuid('shop');

let stand: DaySummaryJobStand;
beforeEach(() => {
  stand = new DaySummaryJobStand();
  const shop = { polisId: SHOP, name: 'Витрина', kind: 'project' };
  stand.polises.push({ ...shop, parentId: COMPANY });
  for (const id of [COMPANY, NESTED]) stand.collectedUpTo(DAWN, id);
});
const collect = async (at = END) => expectOk(await stand.run(at));
const list = async (about: { polisId: string } | { goalId: string }) =>
  expectOk(await stand.list({ ...about, ...WEEK }));
const missed = async (about: { polisId: string } | { goalId: string }) =>
  (await list(about)).summaries.map(({ missed }) => missed);
const summaryId = (place: string, to = END) =>
  Bun.randomUUIDv5(String(to), place);
const entries = async (place: string) => {
  const res = expectOk(await stand.entries(summaryId(place)));
  const ids = (rows: readonly { id: string }[]) => rows.map(({ id }) => id);
  return [ids(res.entered), ids(res.missed)];
};
/** Заменить дело: передали или дали ему свой полис. */
const change = (projectId: string, to: object) => {
  const at = stand.deals.findIndex((deal) => deal.projectId === projectId);
  const [deal] = stand.deals.splice(at, 1);
  if (deal) stand.deals.push({ ...deal, ...to });
};

describe('listDaySummaries', () => {
  it('полиса — его и целей, полис раньше; вложенный полис — отдельно; имена и люди', async () => {
    stand.work('чек', PAY, DAWN + HOUR, 'Нет ключей');
    await collect();
    const { summaries, upTo } = await list({ polisId: SITE });
    expect(upTo).toBe(END);
    expect(summaries.map(({ goal }) => goal?.name)).toEqual([
      undefined,
      'Оплата',
    ]);
    const polis = { polisId: SITE, name: 'Сайт' };
    const goal = { projectId: PAY, name: 'Оплата' };
    const [site, pay] = summaries;
    expect(pay).toEqual({
      ...{ id: summaryId(PAY), polis, goal, day: TODAY },
      ...{ from: DAWN, to: END, timeZone: 'Asia/Oral' },
      deeds: {
        state: pay?.deeds?.state as never,
        count: 1,
        topics: [
          {
            ...{ topic: 'чек', text: 'Сделали чек', at: DAWN + HOUR, count: 1 },
            people: [{ personId: VERA, name: 'Вера' }],
          },
        ],
        outside: { count: 1 },
        blockers: [
          { text: 'Нет ключей', topic: 'чек', day: TODAY, polis, goal },
        ] as never,
      },
      ...{ standing: undefined, made: 'deeds', missed: 0 },
    });
    expect(pay).not.toHaveProperty('words');
    expect(site?.standing).toEqual({
      ...{ due: '2027-02-01', accepted: 3, total: 5 },
    });
    const company = await list({ polisId: COMPANY });
    expect(company.summaries).toHaveLength(1);
    const row = company.summaries[0]?.deeds?.projects?.[0];
    expect(row).toMatchObject({ polis, goals: [{ goal }], blockersTotal: 1 });
  });

  it('у проекта с проектами внутри — их строки, с именами; у компании каждый — одной', async () => {
    const hall = { polisId: testUuid('hall'), name: 'Зал', kind: 'project' };
    stand.polises.push({ ...hall, parentId: SHOP });
    const menu = { projectId: testUuid('menu'), name: 'Меню' };
    stand.deals.push({ ...menu, polisId: hall.polisId });
    stand.work('меню', menu.projectId, DAWN + HOUR, 'Нет цен');
    await collect();
    const [shop] = (await list({ polisId: SHOP })).summaries;
    const row = {
      polis: { polisId: hall.polisId, name: 'Зал' },
      ...{ goalsTotal: 1, steps: { started: 1 }, blockersTotal: 1 },
      goals: [
        {
          goal: menu,
          ...{ state: { step: 'started', at: expect.any(Number) }, count: 1 },
        },
      ],
    };
    expect(shop?.deeds).toEqual({ projects: [row] } as never);
    const [company] = (await list({ polisId: COMPANY })).summaries;
    expect(company?.deeds).toEqual({
      ...{ projects: [row], steps: { started: 1 } },
    } as never);
  });

  it('помех нет — поля нет; дни порознь, от ранних; чужих дней нет', async () => {
    stand.work('а', PAY, DAWN + HOUR);
    stand.work('б', PAY, END + HOUR);
    await collect();
    await collect(END + DAY);
    const { summaries } = await list({ goalId: PAY });
    expect(summaries.map(({ day }) => day)).toEqual([TODAY, '2027-01-12']);
    const [first] = summaries;
    expect(first?.deeds?.topics).toMatchObject([{ text: 'Сделали а' }]);
    expect(first?.deeds?.blockers).toBeUndefined();
    const one = { goalId: PAY, from: '2027-01-12', to: '2027-01-12' };
    expect(expectOk(await stand.list(one)).summaries).toHaveLength(1);
  });

  it('не собирали ни разу — пусто и без upTo; пустой день — только upTo', async () => {
    await collect();
    expect(await list({ polisId: SITE })).toEqual({ summaries: [], upTo: END });
    stand = new DaySummaryJobStand();
    const never = await list({ polisId: SITE });
    expect(never).toEqual({ summaries: [], upTo: undefined });
  });

  it('незнакомые полис и цель — отказ', async () => {
    const alien = testUuid('alien');
    const byPolis = await stand.list({ polisId: alien, ...WEEK });
    expectErr(byPolis, 'POLIS_NOT_FOUND');
    const byGoal = await stand.list({ goalId: alien, ...WEEK });
    expectErr(byGoal, 'PROJECT_NOT_FOUND');
  });

  it('О51: запись пришла после итога — не вошла у места и у всех над ним', async () => {
    stand.work('чек', REFUND, DAWN + HOUR);
    await collect();
    const before = await list({ goalId: REFUND });
    stand.work('поздняя', REFUND, DAWN + 2 * HOUR);
    const after = await list({ goalId: REFUND });
    expect(after.summaries[0]?.deeds).toEqual(
      before.summaries[0]?.deeds as never,
    );
    expect(await missed({ goalId: REFUND })).toEqual([1]);
    expect(await missed({ polisId: SITE })).toEqual([1, 1, 1]);
    expect(await missed({ polisId: COMPANY })).toEqual([1]);
    expect(await missed({ polisId: SHOP })).toEqual([]);
  });

  it('О51: запись другого дня — не этого итога', async () => {
    stand.work('чек', PAY, DAWN + HOUR);
    await collect();
    stand.work('завтра', PAY, END);
    stand.work('вчера', PAY, DAWN - 1);
    expect(await missed({ goalId: PAY })).toEqual([0]);
  });

  it('О52: вошедшую стёрли или скрыли — итог прежний, не вошедших нет', async () => {
    stand.work('чек', PAY, DAWN + HOUR);
    stand.report('отчёт', TODAY, DAWN + HOUR, { goalId: PAY, personId: VERA });
    await collect();
    const work = stand.works.pop();
    if (work) stand.works.push({ ...work, text: undefined, hiddenAt: END });
    const report = stand.reportRepo.restoredOrThrow(testUuid('отчёт'));
    expectOk(report.erase(END));
    await stand.reportRepo.save(report);
    const { summaries } = await list({ goalId: PAY });
    expect(summaries.map(({ missed }) => missed)).toEqual([0]);
    expect(await entries(PAY)).toEqual([[], []]);
  });

  it('О53: цель передали — у нового полиса работа не вошла, у старого всё прежнее', async () => {
    stand.work('чек', PAY, DAWN + HOUR);
    const order = testUuid('order');
    const deal = { projectId: order, name: 'Заказ', polisId: SHOP };
    stand.deals.push({ ...deal });
    stand.work('заказ', order, DAWN + HOUR);
    await collect();
    stand.report('поздний', TODAY, DAWN + HOUR, { goalId: PAY });
    expect(await missed({ polisId: SITE })).toEqual([1, 1]);
    change(PAY, { polisId: SHOP });
    const [shop] = (await list({ polisId: SHOP })).summaries;
    expect(shop?.missed).toBe(1);
    const { summaries } = await list({ polisId: SITE });
    // Отчёт остался за «Сайтом», у цели он больше не висит.
    expect(summaries.map(({ missed }) => missed)).toEqual([1, 0]);
    // Стояла в «Сайте», а имя у неё нынешнее, хоть она и не здесь.
    expect(summaries[1]?.goal).toEqual({ projectId: PAY, name: 'Оплата' });
    expect(await missed({ goalId: PAY })).toEqual([0]);
  });

  it('О60: цель стала проектом — итоги его полиса и прежние, целью', async () => {
    stand.work('а', PAY, DAWN + HOUR);
    await collect();
    const own = testUuid('own');
    const polis = { polisId: own, name: 'Оплата', kind: 'project' };
    stand.polises.push({ ...polis, parentId: SITE });
    change(PAY, { polisId: own, ownPolisId: own });
    stand.work('б', PAY, END + HOUR);
    stand.work('поздняя', PAY, DAWN + 2 * HOUR);
    // Цель внутри нового проекта: её итог — не о нём.
    const inner = { projectId: testUuid('inner'), name: 'Касса' };
    stand.deals.push({ ...inner, polisId: own });
    stand.work('касса', inner.projectId, END + HOUR);
    await collect(END + DAY);
    const { summaries } = await list({ goalId: PAY });
    expect(summaries.map(({ day, polis, goal }) => [day, polis, goal])).toEqual(
      [
        [
          TODAY,
          { polisId: SITE, name: 'Сайт' },
          { projectId: PAY, name: 'Оплата' },
        ],
        ['2027-01-12', { polisId: own, name: 'Оплата' }, undefined],
      ],
    );
    // Место прежней цели занял её полис: опоздавшее видно и там.
    expect(summaries.map(({ missed }) => missed)).toEqual([1, 0]);
  });

  it('первым в ответе итог цели, ушедшей во вложенный полис, — опоздавшее в нём полис видит', async () => {
    await stand.mark(PAY);
    await collect();
    const team = testUuid('team');
    const polis = { polisId: team, name: 'Команда', kind: 'department' };
    stand.polises.push({ ...polis, parentId: SITE });
    change(PAY, { polisId: team });
    change(REFUND, { goalId: undefined });
    stand.work('возврат', REFUND, END + HOUR);
    await collect(END + DAY);
    stand.work('поздняя', PAY, END + 2 * HOUR);
    const { summaries } = await list({ polisId: SITE });
    expect(summaries.map(({ goal, missed }) => [goal?.name, missed])).toEqual([
      ...[
        ['Оплата', 0],
        [undefined, 1],
      ],
      ['Возврат', 0],
    ]);
  });

  it('О64: школа исправила отчёт — итог прежний, не вошедших не прибавилось', async () => {
    stand.report('урок', TODAY, DAWN + HOUR);
    await collect();
    const report = stand.reportRepo.restoredOrThrow(testUuid('урок'));
    expectOk(report.revise({ text: 'Исправлено' }, END));
    await stand.reportRepo.save(report);
    const [site] = (await list({ polisId: SITE })).summaries;
    expect(site).toMatchObject({ words: { text: 'урок' }, missed: 0 });
    const id = summaryId(SITE);
    const { entered } = expectOk(await stand.entries(id));
    expect(entered[0]?.words?.text).toBe('Исправлено');
  });

  it('О102: минуты исправили после сборки — в записи новые, в итоге прежние, и выше', async () => {
    stand.report('урок', TODAY, DAWN + HOUR, { minutes: 90 });
    await collect();
    const report = stand.reportRepo.restoredOrThrow(testUuid('урок'));
    expectOk(report.revise({ text: 'урок', minutes: 60 }, END));
    await stand.reportRepo.save(report);
    for (const polisId of [SITE, COMPANY]) {
      const [summary] = (await list({ polisId })).summaries;
      expect(summary?.minutes).toBe(90);
    }
    const { entered } = expectOk(await stand.entries(summaryId(SITE)));
    expect(entered[0]?.words).toMatchObject({
      ...{ minutes: 60, previous: [{ minutes: 90 }] },
    });
  });

  it('О112: минуты о людях в сумму не идут и у имён в итоге не стоят; в самой записи видны', async () => {
    const vera = testUuid('vera');
    const about = { goalId: PAY, personId: vera, minutes: 45 };
    stand.report('о Вере', TODAY, DAWN + HOUR, about);
    stand.report('урок', TODAY, DAWN + HOUR, { minutes: 90 });
    await collect();
    for (const polisId of [SITE, COMPANY]) {
      const { summaries } = await list({ polisId });
      expect(summaries.map(({ minutes }) => minutes)).toEqual([90]);
      const { words, deeds } = summaries[0] ?? {};
      expect(JSON.stringify([words, deeds])).not.toContain('minutes');
    }
    const { entered } = expectOk(await stand.entries(summaryId(SITE)));
    const said = new Map(entered.map(({ id, words }) => [id, words?.minutes]));
    expect(said.get(testUuid('о Вере'))).toBe(45);
    expect(said.get(testUuid('урок'))).toBe(90);
  });

  it('под рассказом приложения записи людей не вошли; вложенный полис считает сам', async () => {
    const flow = { polisId: testUuid('flow'), name: 'Поток', kind: 'project' };
    stand.polises.push({ ...flow, parentId: SITE });
    const lesson = { projectId: testUuid('lesson'), name: 'Урок' };
    stand.deals.push({ ...lesson, polisId: flow.polisId });
    stand.report('рассказ', TODAY, DAWN + HOUR);
    stand.work('чек', PAY, DAWN + HOUR);
    await collect();
    stand.work('поздняя', lesson.projectId, DAWN + HOUR);
    expect(await missed({ polisId: SITE })).toEqual([1]);
    // У компании не вошли обе.
    expect(await missed({ polisId: COMPANY })).toEqual([2]);
  });

  it('О70: у компании помехи числом: одна на цель внутри проекта; у цели видны пять, прочие числом', async () => {
    for (let i = 0; i < 7; i++) {
      stand.work(`шум ${i}`, PAY, DAWN + i * HOUR, `Помеха ${i}`);
    }
    const order = { projectId: testUuid('order'), name: 'Заказ' };
    stand.deals.push({ ...order, polisId: SHOP });
    stand.work('заказ', order.projectId, DAWN, 'Нет цены');
    await collect();
    const [company] = (await list({ polisId: COMPANY })).summaries;
    expect(company?.deeds?.blockers).toBeUndefined();
    const rows = company?.deeds?.projects?.map(({ polis, blockersTotal }) => {
      return [polis.name, blockersTotal];
    });
    expect(rows?.toSorted()).toEqual([
      ...[
        ['Витрина', 1],
        ['Сайт', 1],
      ],
    ]);
    const [pay] = (await list({ goalId: PAY })).summaries;
    expect(pay?.deeds?.blockers).toHaveLength(5);
    expect(pay?.deeds?.moreBlockers).toBe(2);
  });

  it('прежний итог словами читается, как записан: люди и помехи с именами', async () => {
    const maybeCleared = { kind: 'work', id: testUuid('чек') } as const;
    stand.past('Сверили и вернули', {
      ...{ goalId: PAY, people: [{ personId: VERA, text: 'сверила' }] },
      blockers: [{ text: 'Нет ключей', topic: 'чек', maybeCleared }],
    });
    const [pay] = (await list({ goalId: PAY })).summaries;
    expect(pay).toMatchObject({
      made: 'model',
      words: {
        text: 'Сверили и вернули',
        people: [{ person: { personId: VERA, name: 'Вера' }, text: 'сверила' }],
        blockers: [
          {
            ...{ text: 'Нет ключей', topic: 'чек', maybeCleared },
            polis: { polisId: SITE, name: 'Сайт' },
            goal: { projectId: PAY, name: 'Оплата' },
          },
        ],
      },
    });
    expect(pay).not.toHaveProperty('deeds');
  });

  it('прежний итог словами: помех больше, чем видно, — остальные числом', async () => {
    const blockers = Array.from({ length: 7 }, (_, i) => ({ text: `${i}` }));
    stand.past('Сверили', { blockers });
    const [site] = (await list({ polisId: SITE })).summaries;
    expect(site?.words?.blockers).toHaveLength(5);
    expect(site?.words?.moreBlockers).toBe(2);
  });

  it('цель ушла в другую компанию — в итогах этой, новых и прежних, её имя на месте', async () => {
    stand.work('чек', PAY, DAWN + HOUR);
    const blockers = [{ text: 'Нет бланка', goalId: REFUND }];
    const about = { polisId: COMPANY, day: '2027-01-10', blockers };
    stand.past('Сверили', about);
    await collect();
    for (const id of [PAY, REFUND]) change(id, { polisId: NESTED });
    expect((await list({ polisId: COMPANY })).summaries).toMatchObject([
      { words: { blockers: [{ goal: { name: 'Возврат' } }] } },
      { deeds: { projects: [{ goals: [{ goal: { name: 'Оплата' } }] }] } },
    ]);
  });

  it('метка на самой компании: пометка, что не прислали, читается, а вести нет', async () => {
    await stand.mark(COMPANY);
    stand.work('чек', PAY, DAWN + HOUR);
    await collect();
    const { summaries, upTo } = await list({ polisId: COMPANY });
    expect(upTo).toBe(END);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({ made: 'none', missed: 1 });
    expect(summaries[0]).not.toHaveProperty('words');
    expect(summaries[0]).not.toHaveProperty('deeds');
    expect(stand.notices()).toEqual([]);
  });
});

describe('listSummaryEntries', () => {
  it('О61: порознь; стёртой нет, переданная на месте, день — в поясе итога', async () => {
    stand.work('чек', PAY, DAWN - 1 + DAY);
    stand.task('Описать', DAWN + HOUR);
    stand.report('стёрт', TODAY, DAWN + HOUR, { personId: VERA, goalId: PAY });
    await collect();
    const report = stand.reportRepo.restoredOrThrow(testUuid('стёрт'));
    expectOk(report.erase(END));
    await stand.reportRepo.save(report);
    change(PAY, { polisId: SHOP });
    stand.task('Опоздало', DAWN + 2 * HOUR);
    expect(await entries(SITE)).toEqual([
      [testUuid('Описать'), testUuid('чек')],
      [testUuid('Опоздало')],
    ]);
    const { entered } = expectOk(await stand.entries(summaryId(SITE)));
    expect(entered[1]).toMatchObject({
      ...{ kind: 'work', day: '2027-01-12' },
      person: { personId: VERA, name: 'Вера' },
      polis: { polisId: SHOP, name: 'Витрина' },
      goal: { projectId: PAY, name: 'Оплата' },
    });
  });

  it('по порядку дня, а не по видам записей', async () => {
    stand.report('вечером', TODAY, DAWN + 9 * HOUR);
    stand.work('утром', PAY, DAWN + HOUR);
    await collect();
    // У «Сайта» есть рассказ: работа человека в него не вошла.
    expect(await entries(COMPANY)).toEqual([
      [testUuid('вечером')],
      [testUuid('утром')],
    ]);
    stand.report('ночью', TODAY, DAWN + 12 * HOUR);
    stand.task('днём', DAWN + 5 * HOUR);
    const [, late] = await entries(SITE);
    expect(late).toEqual(['утром', 'днём', 'ночью'].map(testUuid));
  });

  it('поручение, закрытое молча, — среди вошедших; скрытой работы нет', async () => {
    stand.task('Позвонить', DAWN + HOUR, { wordsErasedAt: DAWN + 2 * HOUR });
    await collect();
    expect(await entries(SITE)).toEqual([[testUuid('Позвонить')], []]);
  });

  it('итога нет — DAY_SUMMARY_NOT_FOUND', async () => {
    const res = await stand.entries(testUuid('нет'));
    expectErr(res, 'DAY_SUMMARY_NOT_FOUND');
  });
});

describe('весть «итог готов»', () => {
  const notice = (from: number, to: number, day: string) => ({
    ...{ app: 'bakery', polisId: COMPANY, day, from, to },
    summaryId: summaryId(COMPANY, to),
  });

  it('О72: одна, хозяину компании, без слов; пустой день — нет', async () => {
    stand.work('чек', PAY, DAWN + HOUR);
    await collect();
    await collect(END + HOUR);
    await collect(END + DAY);
    expect(stand.notices()).toEqual([notice(DAWN, END, TODAY)]);
  });

  it('О72: итог одной цели не записался — вести нет, пока не готово', async () => {
    stand.work('а', PAY, DAWN + HOUR);
    stand.work('б', PAY, DAWN + 2 * HOUR);
    const fix = stand.breakSaves(PAY);
    await collect();
    expect(stand.notices()).toEqual([]);
    fix();
    await collect(END + HOUR);
    expect(stand.notices()).toHaveLength(1);
  });

  it('О72: рядом собирал второй процесс — весть одна', async () => {
    stand.work('а', PAY, DAWN + HOUR);
    stand.work('б', PAY, DAWN + 2 * HOUR);
    await Promise.all([stand.run(END), stand.run(END)]);
    expect(stand.notices()).toHaveLength(1);
  });

  it('О73: у компании хозяина нет — вести нет, чей бы ни был проект', async () => {
    const at = stand.polises.findIndex(({ polisId }) => polisId === COMPANY);
    stand.polises[at] = { polisId: COMPANY, name: 'М', kind: 'company' };
    const site = stand.polises.findIndex(({ polisId }) => polisId === SITE);
    const about = { polisId: SITE, name: 'Сайт', kind: 'project' };
    stand.polises[site] = {
      ...about,
      ...{ parentId: COMPANY, ownerApp: 'open-school' },
    };
    stand.work('чек', PAY, DAWN + HOUR);
    await collect();
    expect(stand.of(COMPANY)).toHaveLength(1);
    expect(stand.notices()).toEqual([]);
  });

  it('О74: час сменили, за один день два итога — две вести', async () => {
    stand.work('а', PAY, DAWN + HOUR);
    await collect();
    stand.setHour(19, END + HOUR);
    stand.work('б', PAY, END + 2 * HOUR);
    const next = END + 14 * HOUR;
    await collect(next);
    const [first, second] = stand.notices();
    expect(first?.summaryId).not.toBe(second?.summaryId as never);
    const { summaries } = await list({ polisId: COMPANY });
    expect(summaries.map(({ id }) => id)).toEqual([
      ...[first?.summaryId, second?.summaryId].map(String),
    ]);
    expect(second).toEqual(notice(END, next, '2027-01-12'));
  });
});
