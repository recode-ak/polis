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
  SITE_DEAL,
  VERA,
} from '../../day-summary/job/day-summary-job.fixture';
import { weekIdOf } from '../../week-summary/week-id';

/** Прошлая неделя и её дни; кончилась она в полночь, за пять часов до DAWN. */
const PAST = { from: '2027-01-04', to: '2027-01-10' };
const SUNDAY = DAWN - DAY + HOUR;
/** Неделя собирается 11-го в 9:00, DAWN — 5:00. */
const GATHER = DAWN + 4 * HOUR;
/** Подразделение, проект в нём, проект в проекте и цель прямо в компании. */
const HALL = testUuid('hall');
const SHOP = testUuid('shop');
const WING = testUuid('wing');
const ADS = testUuid('ads');
/** Цель вложена на третью глубину. */
const FEE = testUuid('fee');

let stand: DaySummaryJobStand;
beforeEach(() => {
  stand = new DaySummaryJobStand();
  stand.polises.push(
    { polisId: HALL, name: 'Зал', kind: 'department', parentId: COMPANY },
    { polisId: SHOP, name: 'Витрина', kind: 'project', parentId: HALL },
    { polisId: WING, name: 'Крыло', kind: 'project', parentId: SITE },
  );
  stand.deals.push(
    { projectId: ADS, name: 'Реклама', polisId: COMPANY },
    { projectId: FEE, name: 'Комиссия', polisId: SITE, goalId: REFUND },
  );
  stand.ctx.setNow(GATHER);
});

type Place = { polisId: string } | { goalId: string };
type More = { from?: string; to?: string; entries?: true; personId?: string };
const read = async (place: Place, more: More = {}) =>
  expectOk(await stand.weeks({ ...PAST, ...place, ...more })).weeks;
/** Единственная неделя ответа. */
const past = async (place: Place, more?: More) => {
  const [week, ...others] = await read(place, more);
  if (!week || others.length > 0) throw new Error('Неделя не одна');
  return week;
};
const change = (projectId: string, to: object) => {
  const at = stand.deals.findIndex((deal) => deal.projectId === projectId);
  const [deal] = stand.deals.splice(at, 1);
  if (deal) stand.deals.push({ ...deal, ...to });
};
const since = (polisId: string, at: number) => {
  const index = stand.polises.findIndex((one) => one.polisId === polisId);
  const [polis] = stand.polises.splice(index, 1);
  if (polis) stand.polises.splice(index, 0, { ...polis, since: at });
};
/** Те же записи дня — `listReports` с `inside`. */
const inside = async (place: Place, day: string) =>
  expectOk(
    await stand.reports({
      ...{ ...place, from: day, to: day },
      ...{ timeZone: 'Asia/Oral', inside: true },
    }),
  ).entries;
const LADDER: [string, Place][] = [
  ['сама цель', { goalId: FEE }],
  ['внешняя цель', { goalId: REFUND }],
  ['внешняя над ней', { goalId: PAY }],
  ['проект', { polisId: SITE }],
  ['проект по прежней цели', { goalId: SITE_DEAL }],
  ['компания', { polisId: COMPANY }],
];

describe('И60: от недели до каждой записи', () => {
  it.each(LADDER)(
    'О126, О130: %s — запись третьей глубины одна, с человеком, словами, днём и целью',
    async (_name, place) => {
      stand.work('чек', FEE, SUNDAY);
      const { days } = await past(place, { entries: true });
      expect(days).toMatchObject([
        {
          ...{ day: '2027-01-10', count: 1, summaries: [] },
          entries: [
            {
              ...{ id: testUuid('чек'), kind: 'work', day: '2027-01-10' },
              person: { personId: VERA, name: 'Вера' },
              goal: { projectId: FEE, name: 'Комиссия' },
              polis: { polisId: SITE, name: 'Сайт' },
              words: { text: 'Сделали чек' },
            },
          ],
        },
      ]);
      expect(await inside(place, '2027-01-10')).toEqual(
        days[0]?.entries as never,
      );
      expect((await past(place)).days[0]).not.toHaveProperty('entries');
    },
  );

  it('О126: у подразделения — записи его проекта', async () => {
    stand.report('витрина', '2027-01-06', SUNDAY, { polisId: SHOP });
    const { days } = await past({ polisId: HALL }, { entries: true });
    expect(days).toMatchObject([
      {
        day: '2027-01-06',
        count: 1,
        entries: [{ polis: { name: 'Витрина' } }],
      },
    ]);
  });

  it('О127: сегодняшнее видно, вложенной компании у внешней нет', async () => {
    const today = { from: '2027-01-11', to: '2027-01-11' };
    stand.report('сегодня', today.from, DAWN);
    stand.report('школа', today.from, DAWN, { polisId: NESTED });
    const [week] = await read({ polisId: COMPANY }, today);
    expect(week?.days.map(({ count }) => count)).toEqual([1]);
    const [own] = await read({ polisId: NESTED }, today);
    expect(own?.days.map(({ count }) => count)).toEqual([1]);
  });

  it('О128: помеченное видно и считается', async () => {
    await stand.mark(PAY);
    const about = { goalId: PAY, personId: VERA };
    stand.report('о Вере', '2027-01-05', SUNDAY, about);
    for (const place of [{ goalId: PAY }, { polisId: COMPANY }]) {
      expect((await past(place)).days).toMatchObject([{ count: 1 }]);
    }
  });

  it('О134: запись у внешней и у вложенной — у внешней видны обе, у вложенной одна', async () => {
    stand.report('внешняя', '2027-01-05', SUNDAY, { goalId: PAY });
    stand.report('вложенная', '2027-01-05', SUNDAY + 1, { goalId: REFUND });
    const { days } = await past({ goalId: PAY }, { entries: true });
    expect(days).toMatchObject([
      {
        count: 2,
        entries: [{ goal: { name: 'Оплата' } }, { goal: { name: 'Возврат' } }],
      },
    ]);
    const nested = await past({ goalId: REFUND });
    expect(nested.days).toMatchObject([{ count: 1 }]);
  });

  it('записанное в прежнем полисе идёт за целью, поручение — тоже', async () => {
    stand.report('раньше', '2027-01-05', SUNDAY, {
      polisId: SHOP,
      goalId: PAY,
    });
    stand.task('задача', SUNDAY);
    const [task] = stand.tasks.splice(0);
    const goal = { projectId: PAY, name: 'Оплата' };
    if (task) stand.tasks.push({ ...task, polisId: SHOP, goal });
    for (const place of [{ goalId: PAY }, { polisId: SITE }]) {
      const { days } = await past(place);
      expect(days.map(({ count }) => count)).toEqual([1, 1]);
    }
  });
});

describe('listReports с inside', () => {
  it('О129: без него прежний ответ; порядок по дням, чужих дней и часов нет', async () => {
    stand.work('поздно', FEE, SUNDAY + DAY);
    stand.work('работа', FEE, SUNDAY);
    stand.report('отчёт', '2027-01-09', SUNDAY, { goalId: PAY });
    const about = { polisId: COMPANY, ...PAST, timeZone: 'Asia/Oral' };
    expect(expectOk(await stand.reports(about)).entries).toEqual([]);
    const all = expectOk(await stand.reports({ ...about, inside: true }));
    const names = all.entries.map(({ goal }) => goal?.name);
    expect(names).toEqual(['Оплата', 'Комиссия']);
  });

  it('незнакомые полис и цель — отказ', async () => {
    const about = { ...PAST, timeZone: 'Asia/Oral', inside: true } as const;
    const alien = testUuid('alien');
    const byPolis = await stand.reports({ ...about, polisId: alien });
    expectErr(byPolis, 'POLIS_NOT_FOUND');
    const byGoal = await stand.reports({ ...about, goalId: alien });
    expectErr(byGoal, 'PROJECT_NOT_FOUND');
  });
});

describe('listWeeks: какие недели', () => {
  const months = { from: '2026-12-30', to: '2027-02-20' };
  const mondays = async (place: Place, more: More = {}) =>
    (await read(place, { ...months, ...more })).map(({ from }) => from);

  it('О131: пустые — со дня заведения до закрытия; о человеке — нет', async () => {
    since(COMPANY, SUNDAY);
    expect(await mondays({ polisId: COMPANY })).toEqual([
      '2027-01-04',
      '2027-01-11',
    ]);
    change(PAY, {
      since: { at: DAWN, happened: { day: '2026-12-30' } },
      until: { at: SUNDAY },
    });
    expect(await mondays({ goalId: PAY })).toEqual([
      '2026-12-28',
      '2027-01-04',
    ]);
    expect(await mondays({ goalId: PAY }, { personId: VERA })).toEqual([]);
  });

  it('О131: проект — с дня, когда завели его цель; закрыт — дальше нет', async () => {
    change(SITE_DEAL, { since: { at: SUNDAY - 7 * DAY } });
    const at = stand.polises.findIndex(({ polisId }) => polisId === SITE);
    const closed = { basis: 'всё', at: SUNDAY };
    stand.polises[at] = { ...stand.polises[at], closed } as never;
    expect(await mondays({ polisId: SITE })).toEqual([
      '2026-12-28',
      '2027-01-04',
    ]);
  });

  it('запись вне срока дела неделю показывает', async () => {
    stand.report('рано', '2026-12-31', DAWN);
    expect(await mondays({ polisId: SITE })).toEqual([
      '2026-12-28',
      '2027-01-11',
    ]);
  });

  it('О132: from в середине — неделя целиком; позже нынешней — нет', async () => {
    stand.report('в понедельник', '2027-01-04', DAWN);
    const middle = { from: '2027-01-07', to: '2027-01-07' };
    const [week] = await read({ polisId: SITE }, middle);
    expect(week).toMatchObject({ ...PAST, days: [{ day: '2027-01-04' }] });
    const later = { from: '2027-01-18', to: '2027-01-20' };
    expect(await read({ polisId: SITE }, later)).toEqual([]);
    const tomorrow = { from: '2027-01-12', to: '2027-01-12' };
    expect(await read({ polisId: SITE }, tomorrow)).toHaveLength(1);
  });

  it('О132: 367 дней, человек без цели, оба места — отказ', async () => {
    const long = { polisId: SITE, from: '2026-01-10', to: '2027-01-11' };
    expectErr(await stand.weeks(long), 'INPUT_VALIDATION');
    expectOk(await stand.weeks({ ...long, from: '2026-01-11' }));
    const person = { ...PAST, polisId: SITE, personId: VERA };
    expectErr(await stand.weeks(person), 'INPUT_VALIDATION');
    const both = { ...PAST, polisId: SITE, goalId: PAY };
    expectErr(await stand.weeks(both), 'INPUT_VALIDATION');
  });

  it('незнакомые полис и цель — отказ; пояс — компании', async () => {
    const alien = testUuid('alien');
    const byPolis = await stand.weeks({ ...PAST, polisId: alien });
    expectErr(byPolis, 'POLIS_NOT_FOUND');
    const byGoal = await stand.weeks({ ...PAST, goalId: alien });
    expectErr(byGoal, 'PROJECT_NOT_FOUND');
    const { timeZone } = expectOk(await stand.weeks({ ...PAST, goalId: PAY }));
    expect(timeZone).toBe('Asia/Oral');
  });
});

describe('listWeeks: дни', () => {
  it('О133: итоги только этого места, missed — как в listDaySummaries', async () => {
    stand.collectedUpTo(DAWN - DAY);
    stand.work('чек', REFUND, SUNDAY);
    expectOk(await stand.run(DAWN));
    stand.work('поздняя', REFUND, SUNDAY + 1);
    stand.ctx.setNow(GATHER);
    for (const place of [
      { goalId: REFUND },
      { goalId: PAY },
      { polisId: SITE },
      { goalId: SITE_DEAL },
      { polisId: COMPANY },
    ]) {
      const { days } = await past(place);
      expect(days).toMatchObject([{ day: '2027-01-10', count: 2 }]);
      const known = expectOk(await stand.list({ ...PAST, ...place })).summaries;
      const goalId = 'goalId' in place ? place.goalId : undefined;
      const own = known.filter(
        ({ goal }) =>
          goal?.projectId === (goalId === SITE_DEAL ? undefined : goalId),
      );
      expect(own).toHaveLength(1);
      expect(days[0]?.summaries).toEqual(own);
      expect(own[0]?.missed).toBe(1);
    }
  });

  it('проект, бывший целью: итоги и той поры, по обоим входам одинаково', async () => {
    stand.collectedUpTo(DAWN - 2 * DAY);
    stand.report('цель', '2027-01-09', SUNDAY - DAY, { goalId: PAY });
    expectOk(await stand.run(DAWN - DAY));
    change(PAY, { polisId: SHOP, ownPolisId: SHOP });
    stand.report('проект', '2027-01-10', SUNDAY, { polisId: SHOP });
    expectOk(await stand.run(DAWN));
    stand.ctx.setNow(GATHER);
    const byPolis = await past({ polisId: SHOP });
    expect(byPolis.days.map(({ summaries }) => summaries.length)).toEqual([
      1, 1,
    ]);
    expect(await past({ goalId: PAY })).toEqual(byPolis);
  });

  it('о человеке: только его записи, итогов и ожидания нет', async () => {
    stand.collectedUpTo(DAWN - DAY);
    stand.work('чек', PAY, SUNDAY);
    stand.report('общий', '2027-01-10', SUNDAY, { goalId: PAY });
    expectOk(await stand.run(DAWN));
    const week = await past({ goalId: PAY }, { personId: VERA });
    expect(week).toMatchObject({ days: [{ count: 1, summaries: [] }] });
    expect(week.pending).toBeUndefined();
    expect(week.gatherAt).toBe(GATHER);
  });
});

describe('listWeeks: присланное', () => {
  it('как есть: слова, приложение, срок сейчас; поздний раньше', async () => {
    change(PAY, { due: '2027-03-01' });
    stand.week('первая', { goalId: PAY });
    stand.week('вторая', { goalId: PAY, from: '2027-01-06' }, DAWN + 1);
    const { reports } = await past({ goalId: PAY });
    expect(JSON.parse(JSON.stringify(reports))).toEqual([
      {
        ...{ id: testUuid('вторая'), from: '2027-01-06', to: PAST.to },
        ...{ made: 'app', at: DAWN + 1, app: 'open-school' },
        words: { text: 'вторая', at: DAWN + 1 },
        standing: { due: '2027-03-01' },
      },
      {
        ...{ id: testUuid('первая'), ...PAST, made: 'app' },
        ...{ at: DAWN, app: 'open-school' },
        words: { text: 'первая', at: DAWN },
        standing: { due: '2027-03-01' },
      },
    ]);
  });

  it('О134: о человеке — только у его цели, без срока; внешняя её не видит', async () => {
    change(REFUND, { due: '2027-03-01' });
    stand.week('о Вере', { goalId: REFUND, personId: VERA });
    stand.week('общая', { goalId: REFUND });
    const own = await past({ goalId: REFUND });
    expect(own.reports).toHaveLength(2);
    const { reports } = await past({ goalId: REFUND }, { personId: VERA });
    expect(reports).toMatchObject([
      { person: { personId: VERA, name: 'Вера' }, standing: undefined },
    ]);
    const other = { personId: testUuid('gleb') };
    expect(await read({ goalId: REFUND }, other)).toEqual([]);
    for (const place of [{ goalId: PAY }, { polisId: SITE }]) {
      stand.report(`день ${JSON.stringify(place)}`, PAST.to, SUNDAY);
      expect((await read(place)).flatMap(({ reports }) => reports)).toEqual([]);
    }
  });

  it('в неделе своего последнего дня; о проекте — и то, что прислали о прежней цели', async () => {
    stand.week('длинная', { from: '2027-01-02', to: '2027-01-05' });
    stand.week('о прежней цели', { goalId: SITE_DEAL });
    stand.week('следующая', { to: '2027-01-11' });
    for (const place of [{ polisId: SITE }, { goalId: SITE_DEAL }]) {
      const { reports } = await past(place);
      const texts = reports.map(({ words }) => words?.text);
      expect(texts.toSorted()).toEqual(['длинная', 'о прежней цели']);
      expect(reports[0]?.standing).toEqual({ due: '2027-02-01' });
    }
  });

  it('стёртое — без слов', async () => {
    const week = stand.week('стёртая', { goalId: PAY });
    expectOk(week.erase(DAWN + 1));
    stand.sentRepo.seed({ ...week.snapshot(), version: week.version + 1 });
    const { reports } = await past({ goalId: PAY });
    expect(reports).toMatchObject([{ made: 'app', words: undefined }]);
  });
});

describe('listWeeks: ждать ли отчёта', () => {
  beforeEach(() => {
    stand.ctx.setNow(GATHER - 1);
    for (const id of [COMPANY, HALL, SITE]) since(id, SUNDAY);
    change(PAY, { since: { at: SUNDAY } });
  });
  const pending = async (place: Place) => (await past(place)).pending;

  it('до часа — у всех; настал — ни у кого, и gatherAt нет', async () => {
    const places = [COMPANY, HALL, SITE].map((polisId) => ({ polisId }));
    for (const place of [...places, { goalId: PAY }]) {
      stand.ctx.setNow(GATHER - 1);
      expect(await past(place)).toMatchObject({
        ...{ gatherAt: GATHER, pending: true, reports: [] },
      });
      stand.ctx.setNow(GATHER);
      const { pending, gatherAt } = await past(place);
      expect([pending, gatherAt]).toEqual([undefined, undefined]);
    }
  });

  it('О137: метка — у проекта и цели не ждать, у компании — ждать', async () => {
    await stand.mark(COMPANY);
    expect(await pending({ goalId: PAY })).toBeUndefined();
    expect(await pending({ polisId: SITE })).toBeUndefined();
    expect(await pending({ polisId: COMPANY })).toBe(true);
    expect(await pending({ polisId: HALL })).toBe(true);
  });

  it('общий прислали — не ждать; о человеке, стёртый — ждать', async () => {
    stand.week('о Вере', { goalId: PAY, personId: VERA });
    expect(await pending({ goalId: PAY })).toBe(true);
    const erased = stand.week('стёртая', { goalId: PAY });
    expectOk(erased.erase(DAWN));
    stand.sentRepo.seed({ ...erased.snapshot(), version: erased.version + 1 });
    expect(await pending({ goalId: PAY })).toBe(true);
    stand.week('общая', { goalId: PAY });
    expect(await pending({ goalId: PAY })).toBeUndefined();
    stand.week('о компании', { polisId: COMPANY });
    expect(await pending({ polisId: COMPANY })).toBe(true);
  });
});

describe('listWeeks: строки', () => {
  beforeEach(() => since(COMPANY, SUNDAY));
  const rowsOf = async (polisId: string) => {
    const { reports } = await past({ polisId });
    return reports.find(({ made }) => made === 'rows');
  };
  const names = async (polisId: string) =>
    (await rowsOf(polisId))?.rows?.map(({ goal, polis }) => {
      return goal?.name ?? polis.name;
    });

  it('О154: самые верхние места с отчётом; вложенной компании нет', async () => {
    stand.week('сайт');
    stand.week('крыло', { polisId: WING });
    stand.week('витрина', { polisId: SHOP });
    stand.week('реклама', { polisId: COMPANY, goalId: ADS }, DAWN + 5);
    stand.week('школа', { polisId: NESTED });
    const story = await rowsOf(COMPANY);
    expect(JSON.parse(JSON.stringify(story))).toEqual({
      ...{ id: weekIdOf({ polisId: COMPANY }, PAST.to), ...PAST },
      ...{ made: 'rows', at: DAWN + 5 },
      rows: [
        {
          ...{ polis: { polisId: SITE, name: 'Сайт' }, made: 'app' },
          ...{ brief: 'сайт', standing: { due: '2027-02-01' } },
        },
        {
          ...{ polis: { polisId: SHOP, name: 'Витрина' }, made: 'app' },
          brief: 'витрина',
        },
        {
          polis: { polisId: COMPANY, name: 'Мастерская' },
          goal: { projectId: ADS, name: 'Реклама' },
          ...{ made: 'app', brief: 'реклама' },
        },
      ],
    });
    expect(await names(HALL)).toEqual(['Витрина']);
    expect(await names(SITE)).toBeUndefined();
  });

  it('О155: только мимо строк — rows пустой, а не отсутствует; at — последняя запись', async () => {
    stand.report('о компании', PAST.from, DAWN - 7, { polisId: COMPANY });
    await stand.mark(PAY);
    const about = { goalId: PAY, personId: VERA };
    stand.report('о Вере', PAST.to, DAWN - 3, about);
    expect(await rowsOf(COMPANY)).toMatchObject({
      ...{ rows: [], other: { count: 2 }, at: DAWN - 3 },
    });
    stand.week('сайт');
    const story = await rowsOf(COMPANY);
    expect(story).toMatchObject({ rows: [{}], other: { count: 1 }, at: DAWN });
  });

  it('О155: всё в строках — other нет; ничего нет — и строк нет', async () => {
    expect(await rowsOf(COMPANY)).toBeUndefined();
    stand.week('сайт');
    stand.work('чек', FEE, SUNDAY);
    stand.report('чужая неделя', '2027-01-11', DAWN, { polisId: COMPANY });
    const story = await rowsOf(COMPANY);
    expect(story?.rows).toHaveLength(1);
    expect(story).not.toHaveProperty('other');
    expect(story).not.toHaveProperty('moreRows');
  });

  it('О156: стёрли или прислали о человеке — строки нет', async () => {
    stand.week('о Вере', { goalId: PAY, personId: VERA });
    const week = stand.week('сайт');
    expect(await names(COMPANY)).toEqual(['Сайт']);
    expectOk(week.erase(DAWN + 1));
    stand.sentRepo.seed({ ...week.snapshot(), version: week.version + 1 });
    expect(await rowsOf(COMPANY)).toBeUndefined();
  });

  it('О158: строк 35 — видно 30, остальное числом', async () => {
    for (let n = 0; n < 35; n += 1) {
      const projectId = testUuid(`goal-${n}`);
      stand.deals.push({ projectId, name: `Цель ${n}`, polisId: COMPANY });
      stand.week(`неделя ${n}`, { polisId: COMPANY, goalId: projectId });
    }
    const story = await rowsOf(COMPANY);
    expect(story?.rows).toHaveLength(30);
    expect(story?.moreRows).toBe(5);
  });

  it('О159: о подразделении — оно и строка; о компании — первой, строки следом', async () => {
    stand.week('зал', { polisId: HALL });
    stand.week('витрина', { polisId: SHOP });
    stand.week('о компании', { polisId: COMPANY });
    await stand.mark(COMPANY);
    expect(await names(COMPANY)).toEqual(['Зал']);
    const { reports } = await past({ polisId: COMPANY });
    expect(reports.map(({ made }) => made)).toEqual(['app', 'rows']);
  });

  it('неделя не обработана — строк ещё нет', async () => {
    stand.week('сайт');
    stand.ctx.setNow(GATHER - 1);
    expect(await past({ polisId: COMPANY })).toMatchObject({
      ...{ pending: true, reports: [] },
    });
  });
});
