import { beforeEach, describe, expect, it } from 'bun:test';
import {
  ListDealStepsUcDef,
  ListDealTasksUcDef,
  ListDoneTasksUcDef,
} from '@polis/domain/projects/contract';
import { type DealSteps, ListWeeksUcDef } from '@polis/domain/reports';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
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

describe('listWeeks: чьи записи', () => {
  it('цель ушла — записанное до того осталось и у прежнего полиса, новое — нет', async () => {
    stand.report('до', '2027-01-05', SUNDAY, { goalId: PAY });
    change(PAY, { polisId: SHOP });
    stand.report('после', '2027-01-06', SUNDAY, { goalId: PAY, polisId: SHOP });
    const dates = async (place: Place) =>
      (await past(place)).days.map(({ day }) => day);
    expect(await dates({ polisId: SITE })).toEqual(['2027-01-05']);
    expect(await dates({ polisId: SHOP })).toEqual([
      ...['2027-01-05', '2027-01-06'],
    ]);
    expect(await inside({ polisId: SITE }, '2027-01-05')).toHaveLength(1);
  });

  it('у цели есть итог дня — записи соседних целей к ней не попадают', async () => {
    stand.collectedUpTo(DAWN - DAY);
    stand.work('чек', REFUND, SUNDAY);
    stand.work('вход', PAY, SUNDAY);
    expectOk(await stand.run(DAWN));
    stand.ctx.setNow(GATHER);
    const { days } = await past({ goalId: REFUND }, { entries: true });
    expect(days).toMatchObject([{ count: 1, summaries: [{}] }]);
    expect(days[0]?.entries?.map(({ id }) => id)).toEqual([testUuid('чек')]);
  });

  it('внутри дня — по времени, а не по роду записи', async () => {
    stand.work('третья', PAY, SUNDAY + 2);
    stand.work('первая', PAY, SUNDAY);
    stand.report('вторая', PAST.to, SUNDAY + 1, { goalId: PAY });
    const { days } = await past({ goalId: PAY }, { entries: true });
    expect(days[0]?.entries?.map(({ id }) => id)).toEqual([
      ...['первая', 'вторая', 'третья'].map((name) => testUuid(name)),
    ]);
  });
});

describe('listReports с inside', () => {
  it('О129: без него прежний ответ; порядок по дням, чужих дней и часов нет', async () => {
    stand.work('поздно', FEE, SUNDAY + DAY);
    stand.work('накануне', FEE, Date.parse(PAST.from) - 12 * HOUR);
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

  it('О131: закрыли в понедельник — и эта неделя ещё его', async () => {
    const until = { at: DAWN, happened: { day: '2027-01-11' } };
    change(PAY, { since: { at: SUNDAY }, until });
    expect(await mondays({ goalId: PAY })).toEqual([
      ...['2027-01-04', '2027-01-11'],
    ]);
  });

  it('О131: цель завели позже полиса — пустые с её дня', async () => {
    since(SITE, SUNDAY - 14 * DAY);
    change(PAY, { since: { at: SUNDAY } });
    expect(await mondays({ goalId: PAY })).toEqual([
      ...['2027-01-04', '2027-01-11'],
    ]);
    expect(await mondays({ polisId: SITE })).toHaveLength(3);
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

  it.each(['2027-02-30', '2027-13-45', 'x', ''])(
    'дня «%s» нет — отказ, а не сбой',
    async (day) => {
      const place = { ...PAST, polisId: SITE };
      const byFrom = await stand.weeks({ ...place, from: day });
      expectErr(byFrom, 'INPUT_VALIDATION');
      const byTo = await stand.weeks({ ...place, to: day });
      expectErr(byTo, 'INPUT_VALIDATION');
    },
  );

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

  it('последний день недели: ссылка на неё — у итога компании, а не её цели', async () => {
    stand.collectedUpTo(DAWN - DAY);
    stand.work('реклама', ADS, SUNDAY);
    expectOk(await stand.run(DAWN));
    const about = { ...PAST, polisId: COMPANY };
    const { summaries } = expectOk(await stand.list(about));
    expect(summaries.map(({ goal, week }) => [goal?.name, week?.to])).toEqual([
      ...[
        [undefined, PAST.to],
        ['Реклама', undefined],
      ],
    ]);
    const { days } = await past({ goalId: ADS });
    expect(days[0]?.summaries).toHaveLength(1);
    expect(days[0]?.summaries[0]?.week).toBeUndefined();
  });

  it('запись с тех пор скрыли — день с его итогом остаётся', async () => {
    stand.collectedUpTo(DAWN - DAY);
    stand.work('чек', PAY, SUNDAY);
    expectOk(await stand.run(DAWN));
    stand.works.splice(0);
    const { days } = await past({ goalId: PAY });
    expect(days).toMatchObject([{ day: PAST.to, count: 0, summaries: [{}] }]);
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

  it('недель несколько — каждый в своей, и кончившийся в понедельник', async () => {
    stand.week('первая');
    stand.week('по понедельник', { to: '2027-01-11' });
    stand.week('вторая', { from: '2027-01-11', to: '2027-01-17' });
    stand.ctx.setNow(GATHER + 7 * DAY);
    const all = await read({ polisId: SITE }, { ...PAST, to: '2027-01-17' });
    const texts = all.map(({ reports }) =>
      reports.map(({ words }) => words?.text ?? '').toSorted(),
    );
    expect(texts).toEqual([['первая'], ['вторая', 'по понедельник']]);
  });

  it('пришли разом — по id, а не как легли', async () => {
    const names = ['раз', 'два', 'три', 'четыре'].toSorted((a, b) =>
      testUuid(b).localeCompare(testUuid(a)),
    );
    for (const name of names) stand.week(name, { goalId: PAY });
    const { reports } = await past({ goalId: PAY });
    expect(reports.map(({ words }) => words?.text)).toEqual(names.toReversed());
  });

  it('у проекта два дела — срок живого, а не закрытого', async () => {
    stand.deals.push({
      ...{ projectId: testUuid('прежнее'), name: 'Прежнее', polisId: SITE },
      ...{ ownPolisId: SITE, closed: true, due: '2026-02-01' },
    });
    stand.week('сайт');
    const { reports } = await past({ polisId: SITE });
    expect(reports[0]?.standing).toEqual({ due: '2027-02-01' });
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

  it.each([COMPANY, SHOP])(
    'И60: цель с отчётом передали из проекта со строкой — новая запись в other',
    async (polisId) => {
      stand.week('сайт');
      stand.week('оплата', { goalId: PAY });
      change(PAY, { polisId });
      stand.report('после', PAST.to, SUNDAY, { goalId: PAY, polisId });
      expect(await names(COMPANY)).toEqual(['Сайт']);
      expect((await rowsOf(COMPANY))?.other).toEqual({ count: 1 });
    },
  );

  it('у цели прямо в компании строк нет: она говорит сама', async () => {
    const about = { polisId: COMPANY, goalId: ADS };
    stand.report('снял ролик', PAST.to, SUNDAY, about);
    expect((await past({ goalId: ADS })).reports).toEqual([]);
    stand.week('реклама', about);
    stand.ctx.setNow(GATHER - 1);
    const week = await past({ goalId: ADS });
    expect(week.reports.map(({ made }) => made)).toEqual(['app']);
    expect(week.pending).toBeUndefined();
  });

  it('о человеке в подразделении, бывшем целью, строк нет', async () => {
    const goalId = testUuid('зал-цель');
    const deal = { projectId: goalId, name: 'Зал', polisId: HALL };
    stand.deals.push({ ...deal, ownPolisId: HALL });
    const about = { polisId: SHOP, personId: VERA };
    stand.report('о Вере', PAST.to, SUNDAY, about);
    expect(await names(HALL)).toEqual([]);
    const { reports, days } = await past({ goalId }, { personId: VERA });
    expect(days).toMatchObject([{ count: 1 }]);
    expect(reports).toEqual([]);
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

describe('listWeeks: собранное polis', () => {
  it('рассказ, помехи с именами и срок на миг сборки; присланный — раньше', async () => {
    const entry = { kind: 'work' as const, id: testUuid('снял') };
    const maybeCleared = { day: '2027-01-09', entry };
    const about = {
      goalId: PAY,
      blockers: [
        { text: 'Нет чека', topic: 'Чеки', goalId: REFUND },
        { text: 'Ждём ключ', maybeCleared },
      ],
    };
    stand.gathered('Собрали', about);
    const { reports } = await past({ goalId: PAY });
    expect(JSON.parse(JSON.stringify(reports))).toEqual([
      {
        ...{ id: weekIdOf({ polisId: SITE, goalId: PAY }, PAST.to), ...PAST },
        ...{ made: 'model', at: GATHER, missed: 0 },
        standing: { due: '2027-03-01', accepted: 1, total: 4 },
        words: {
          ...{ text: 'Собрали', at: GATHER },
          blockers: [
            {
              ...{ text: 'Нет чека', topic: 'Чеки', day: PAST.to },
              polis: { polisId: SITE, name: 'Сайт' },
              goal: { projectId: REFUND, name: 'Возврат' },
            },
            {
              ...{ text: 'Ждём ключ', day: PAST.to, maybeCleared },
              polis: { polisId: SITE, name: 'Сайт' },
              goal: { projectId: PAY, name: 'Оплата' },
            },
          ],
        },
      },
    ]);
    stand.week('прислали позже', { goalId: PAY }, GATHER + HOUR);
    const both = (await past({ goalId: PAY })).reports;
    expect(both.map(({ made }) => made)).toEqual(['app', 'model']);
  });

  it('О162: собрали, а соседние места ещё нет — отчёт виден, ждать нечего', async () => {
    stand.gathered('Собрали', { goalId: PAY });
    stand.ctx.setNow(GATHER - 1);
    const week = await past({ goalId: PAY });
    expect(week).toMatchObject({ reports: [{ made: 'model' }] });
    expect(week.pending).toBeUndefined();
  });

  it('неделя проекта, пока он был целью, — его; цели внутри — нет', async () => {
    stand.gathered('Была целью', { goalId: SITE_DEAL, polisId: COMPANY });
    stand.gathered('О цели', { goalId: PAY });
    const texts = async (place: Place) =>
      (await past(place)).reports.map(({ words }) => words?.text);
    expect(await texts({ polisId: SITE })).toEqual(['Была целью']);
    expect(await texts({ goalId: SITE_DEAL })).toEqual(['Была целью']);
    expect(await texts({ goalId: REFUND })).toEqual([]);
  });

  it('о человеке — собранного нет', async () => {
    stand.gathered('Собрали', { goalId: PAY });
    stand.work('чек', PAY, SUNDAY);
    const { reports } = await past({ goalId: PAY }, { personId: VERA });
    expect(reports).toEqual([]);
  });

  it('О133, О146: missed — записи недели, не вошедшие в её дни; отчёт прежний', async () => {
    stand.collectedUpTo(DAWN - 7 * DAY);
    for (const day of [1, 2, 3]) {
      stand.work(`день ${day}`, PAY, DAWN - day * DAY + HOUR);
    }
    for (const day of [6, 5, 4, 3, 2, 1, 0]) await stand.run(DAWN - day * DAY);
    const daysOf = (place: string) => stand.of(place).map(({ uuid }) => uuid);
    stand.gathered('О цели', { goalId: PAY, days: daysOf(PAY) });
    stand.gathered('О сайте', { days: daysOf(SITE) });
    const missed = async (place: Place) => {
      const [story] = (await past(place)).reports;
      return [story?.words?.text, story?.missed];
    };
    expect(await missed({ goalId: PAY })).toEqual(['О цели', 0]);
    expect(await missed({ polisId: SITE })).toEqual(['О сайте', 0]);
    stand.report('опоздал', '2027-01-07', GATHER + 1, { goalId: PAY });
    stand.report('чужой день', '2027-01-11', GATHER + 1, { goalId: PAY });
    expect(await missed({ goalId: PAY })).toEqual(['О цели', 1]);
    expect(await missed({ polisId: SITE })).toEqual(['О сайте', 1]);
    expect(await missed({ goalId: REFUND })).toEqual([undefined, undefined]);
  });

  it('цель пришла из компании с другой неделей — missed и за дни до этой', async () => {
    stand.gathered('По своим дням', { goalId: PAY, to: '2027-01-06' });
    stand.report('до недели', '2027-01-01', DAWN, { goalId: PAY });
    stand.report('раньше неё', '2026-12-30', DAWN, { goalId: PAY });
    const { reports } = await past({ goalId: PAY });
    expect(reports).toMatchObject([{ missed: 1 }]);
  });
});

describe('listWeeks: строки из собранного', () => {
  beforeEach(() => since(COMPANY, SUNDAY));
  const story = async () => {
    const { reports } = await past({ polisId: COMPANY });
    return reports.find(({ made }) => made === 'rows');
  };

  it('начало, срок и пять помех из отчёта; живая помеха — выше срока', async () => {
    const blockers = Array.from({ length: 7 }, (_, n) => ({ text: `П${n}` }));
    stand.gathered('Витрина готова.', { polisId: SHOP });
    stand.gathered('Сайт стоит.', { blockers });
    stand.gathered('Цель внутри.', { goalId: PAY });
    const rows = (await story())?.rows;
    expect(rows).toMatchObject([
      { polis: { name: 'Сайт' }, made: 'model', brief: 'Сайт стоит.' },
      { polis: { name: 'Витрина' }, standing: { accepted: 1, total: 4 } },
    ]);
    expect(rows?.[0]?.blockers).toHaveLength(5);
    expect(rows?.[0]?.moreBlockers).toBe(2);
    expect(rows?.[1]).not.toHaveProperty('blockers');
  });

  it('прислали и собрали — в строке присланный; missed у строк нет', async () => {
    stand.gathered('Собрали');
    stand.week('Прислали');
    const rows = await story();
    expect(rows?.rows).toMatchObject([{ made: 'app', brief: 'Прислали' }]);
    expect(rows).not.toHaveProperty('missed');
  });

  it('О155: помехи мимо строк — из итогов дней компании, без тех, что в строках', async () => {
    stand.deals.push({
      ...{ projectId: testUuid('co-deal'), name: 'Мастерская' },
      ...{ polisId: COMPANY, ownPolisId: COMPANY },
    });
    const own = testUuid('co-deal');
    const at = DAWN - 3 * DAY + HOUR;
    const blockers = Array.from({ length: 6 }, (_, n) => ({
      ...{ text: `Мешает ${n}`, at: at + n },
    }));
    for (const { text, at } of blockers) stand.work(text, own, at);
    for (const name of ['снято', 'починили']) stand.work(name, own, at);
    stand.work('сайт', PAY, at);
    const maybeCleared = { kind: 'work', id: testUuid('починили') } as const;
    stand.past('Работали', {
      ...{ polisId: COMPANY, day: '2027-01-08' },
      blockers: [
        ...blockers,
        { text: 'Сломан станок', at: at - DAY, maybeCleared },
        { ...{ polisId: SITE, goalId: PAY }, text: 'Нет ключа', at },
      ],
    });
    stand.collectedUpTo(DAWN);
    stand.ctx.setNow(GATHER);
    stand.gathered('Сайт стоит');
    const { rows, other } = (await story()) ?? {};
    expect(rows).toMatchObject([{ polis: { name: 'Сайт' } }]);
    expect(other?.count).toBe(8);
    expect(other?.blockers?.map(({ text }) => text)).toEqual(
      [5, 4, 3, 2, 1].map((n) => `Мешает ${n}`),
    );
    expect(other?.moreBlockers).toBe(2);
    expect(other?.blockers?.[0]).toMatchObject({
      ...{ day: '2027-01-08', polis: { name: 'Мастерская' } },
    });
  });
});

describe('listWeeks: помехи недели без дел', () => {
  const NEXT = { from: '2027-01-11', to: '2027-01-17' };
  const LATER = { from: '2027-01-18', to: '2027-01-24' };
  beforeEach(() => stand.ctx.setNow(GATHER + 14 * DAY));
  const live = { text: 'Нет ключа', topic: 'Ключи' };
  const cleared = { text: 'Нет чека', maybeCleared: { day: PAST.to } };
  const carried = async (place: Place, more: More = NEXT) =>
    (await past(place, more)).carried?.map(({ text, polis, goal }) => {
      return `${text}: ${goal?.name ?? polis.name}`;
    });

  it('О150: живая — в каждой пустой неделе, «возможно, снятой» нет; в своей неделе — нет', async () => {
    stand.gathered('Стоим', { goalId: PAY, blockers: [live, cleared] });
    expect(await carried({ goalId: PAY }, PAST)).toBeUndefined();
    expect(await past({ goalId: PAY }, NEXT)).toMatchObject({
      reports: [],
      carried: [{ ...live, day: PAST.to, polis: { name: 'Сайт' } }],
    });
    expect(await carried({ goalId: PAY }, LATER)).toEqual([
      'Нет ключа: Оплата',
    ]);
    const both = await read({ goalId: PAY }, { ...PAST, to: LATER.to });
    expect(both.map((week) => week.carried?.length)).toEqual([undefined, 1, 1]);
  });

  it('О150: дела пошли неделей позже — в пустой до них помеха стоит', async () => {
    stand.gathered('Стоим', { goalId: PAY, blockers: [live] });
    stand.work('дело', PAY, DAWN + 8 * DAY);
    const both = await read({ goalId: PAY }, { ...NEXT, to: LATER.to });
    expect(both.map((week) => week.carried?.length)).toEqual([1, undefined]);
  });

  it('О150: последний отчёт без помех — нести нечего; пометили — нет', async () => {
    stand.gathered('Стоим', { goalId: PAY, blockers: [live] });
    await stand.mark(PAY);
    expect(await carried({ goalId: PAY })).toBeUndefined();
    await stand.mark(PAY, null);
    expect(await carried({ goalId: PAY })).toHaveLength(1);
    stand.gathered('Поехали', { goalId: PAY, to: NEXT.to });
    expect(await carried({ goalId: PAY }, LATER)).toBeUndefined();
  });

  it('не обработана, есть запись или присланное, о человеке — нет', async () => {
    stand.gathered('Стоим', { goalId: PAY, blockers: [live] });
    stand.ctx.setNow(GATHER + 7 * DAY - 1);
    expect(await carried({ goalId: PAY })).toBeUndefined();
    stand.ctx.setNow(GATHER + 14 * DAY);
    stand.work('о человеке', PAY, DAWN + 8 * DAY);
    const person = { ...LATER, personId: VERA };
    expect(await carried({ goalId: PAY }, person)).toBeUndefined();
    expect(await carried({ goalId: PAY }, LATER)).toBeUndefined();
    expect(await carried({ goalId: PAY })).toHaveLength(1);
    stand.sentWeek('прислали', { goalId: PAY });
    expect(await carried({ goalId: PAY })).toBeUndefined();
  });

  it('О160: у компании — о молчащем проекте, рядом со строкой другого', async () => {
    stand.gathered('Сайт стоит', { blockers: [live] });
    stand.gathered('Витрина стоит', { polisId: SHOP, blockers: [live] });
    stand.gathered('Витрина ожила', { polisId: SHOP, to: NEXT.to });
    const week = await past({ polisId: COMPANY }, NEXT);
    expect(week.reports[0]?.rows).toHaveLength(1);
    expect(await carried({ polisId: COMPANY })).toEqual(['Нет ключа: Сайт']);
    expect(await carried({ polisId: HALL })).toBeUndefined();
    expect(await carried({ polisId: SITE })).toEqual(['Нет ключа: Сайт']);
  });

  it('О160: закрыли к концу недели — нет, позже — ещё есть; и помеха закрытой цели', async () => {
    const about = { goalId: REFUND, ...live };
    stand.gathered('Сайт стоит', { blockers: [live, about] });
    const names = ['Нет ключа: Возврат', 'Нет ключа: Сайт'];
    expect((await carried({ polisId: COMPANY }))?.toSorted()).toEqual(names);
    change(REFUND, { until: { at: DAWN + 3 * DAY } });
    expect(await carried({ polisId: COMPANY })).toEqual(['Нет ключа: Сайт']);
    change(REFUND, { until: { at: DAWN + 6 * DAY } });
    expect(await carried({ polisId: COMPANY })).toHaveLength(1);
    change(REFUND, { until: { at: DAWN + 9 * DAY } });
    expect(await carried({ polisId: COMPANY })).toHaveLength(2);
    expect(await carried({ polisId: COMPANY }, LATER)).toHaveLength(1);
    const site = stand.polises.findIndex(({ polisId }) => polisId === SITE);
    const [polis] = stand.polises.splice(site, 1);
    const closed = { basis: 'готово', at: DAWN + 3 * DAY };
    if (polis) stand.polises.push({ ...polis, closed });
    expect(await carried({ polisId: COMPANY })).toBeUndefined();
  });

  it('одна помеха у цели и у проекта над ней — раз; больше двадцати — поздние', async () => {
    const day = (n: number) =>
      `2027-01-${String(4 + (n % 7)).padStart(2, '0')}`;
    const many = Array.from({ length: 25 }, (_, n) => ({
      ...{ text: `П${n}`, day: day(n), at: DAWN - DAY + n },
      goalId: PAY,
    }));
    stand.gathered('Сайт', { blockers: many });
    stand.gathered('Оплата', { goalId: PAY, blockers: many });
    const found = await carried({ polisId: COMPANY });
    expect(found).toHaveLength(20);
    expect(found?.[0]).toBe('П24: Оплата');
    expect(new Set(found).size).toBe(20);
  });

  it('проект был целью: помехи той поры — его, один раз', async () => {
    const was = { goalId: SITE_DEAL, polisId: COMPANY };
    stand.gathered('Была целью', { ...was, blockers: [live] });
    expect(await carried({ polisId: SITE })).toHaveLength(1);
    expect(await carried({ polisId: COMPANY })).toHaveLength(1);
    stand.gathered('Стал проектом', { to: NEXT.to });
    expect(await carried({ polisId: SITE }, LATER)).toBeUndefined();
  });

  describe('между отчётом и пустой неделей', () => {
    const done = () =>
      stand.projects.received.filter(({ def }) => def === ListDoneTasksUcDef)
        .length;
    const asks = async (place: Place, more: More) => {
      const before = done();
      await read(place, more);
      return done() - before;
    };

    it('были дела — помеха не возвращается, спрашивали о них или нет', async () => {
      stand.gathered('Стоим', { goalId: PAY, blockers: [live] });
      expect(await carried({ goalId: PAY }, LATER)).toHaveLength(1);
      // Вложенная цель помечена, отчёта о неделе нет.
      stand.work('дело', REFUND, DAWN + DAY);
      for (const place of [
        { goalId: PAY },
        { polisId: SITE },
        { polisId: COMPANY },
      ]) {
        expect(await carried(place, LATER)).toBeUndefined();
      }
      const all = await read({ goalId: PAY }, { ...PAST, to: LATER.to });
      expect(all.map((week) => week.carried)).toEqual([
        ...[undefined, undefined, undefined],
      ]);
    });

    it('неделю рассказало приложение — тоже дела', async () => {
      stand.gathered('Стоим', { goalId: PAY, blockers: [live] });
      stand.sentWeek('сами', { goalId: PAY });
      expect(await carried({ goalId: PAY }, LATER)).toBeUndefined();
      expect(await carried({ polisId: COMPANY }, LATER)).toBeUndefined();
    });

    it('дела в другом месте чужую помеху не снимают', async () => {
      stand.gathered('Стоим', { goalId: PAY, blockers: [live] });
      stand.gathered('Витрина стоит', { polisId: SHOP, blockers: [live] });
      stand.work('реклама', ADS, DAWN + DAY);
      stand.work('оплата', PAY, DAWN + DAY);
      expect(await carried({ polisId: COMPANY }, LATER)).toEqual([
        'Нет ключа: Витрина',
      ]);
    });

    it('из двух отчётов — последний: старый, о проекте-цели, читают позже', async () => {
      stand.gathered('Стал проектом', { to: NEXT.to, blockers: [live] });
      const was = { goalId: SITE_DEAL, polisId: COMPANY };
      stand.gathered('Был целью', { ...was, blockers: [{ text: 'Старая' }] });
      const all = await read({ polisId: SITE }, { ...PAST, to: LATER.to });
      expect(all[2]?.carried?.map(({ text }) => text)).toEqual(['Нет ключа']);
      expect(await carried({ polisId: SITE }, LATER)).toHaveLength(1);
    });

    it('лишний раз соседей не спрашиваем: отчёт встык, нести нечего, неделя ещё идёт', async () => {
      const at = { polisId: COMPANY };
      stand.gathered('Стоим', { goalId: PAY, blockers: [live] });
      const LAST = { from: '2027-01-25', to: '2027-01-31' };
      expect([await asks(at, NEXT), await asks(at, LATER)]).toEqual([1, 2]);
      expect(await asks(at, LAST)).toBe(1);
      stand.gathered('Витрина стоит', { polisId: SHOP, blockers: [live] });
      await stand.mark(PAY);
      await read(at, LATER);
      // И спрашиваем только о месте с помехой.
      expect(stand.projects.received.at(-1)?.input).toMatchObject({
        ...{ polisIds: [SHOP], goalIds: [] },
      });
      await stand.mark(SHOP);
      expect(await asks(at, LATER)).toBe(1);
    });
  });
});

describe('listWeeks: неделя из дел', () => {
  /** Среда недели, которую складывают. */
  const WEDNESDAY = DAWN - 5 * DAY + 5 * HOUR;
  const LONG = 'слово '.repeat(60).trim();
  beforeEach(() => stand.collectedUpTo(DAWN - 7 * DAY));
  const gather = async (at = GATHER) => {
    const first = at - 4 * HOUR - 6 * DAY;
    for (let n = 0; n < 7; n += 1) expectOk(await stand.run(first + n * DAY));
    expectOk(await stand.run(at));
  };
  /** Ответ таким, каким уйдёт: прошёл схему, лишнего в нём нет. */
  const sentAs = async (place: Place, more: More = {}) => {
    const asked = { ...PAST, ...place, ...more };
    const answer = expectOk(await stand.weeks(asked));
    const { output } = ListWeeksUcDef;
    const plain = JSON.parse(JSON.stringify(answer));
    expect(JSON.parse(JSON.stringify(v.parse(output, answer)))).toEqual(plain);
    return plain.weeks as Awaited<ReturnType<typeof read>>;
  };
  const weekOf = async (place: Place, more: More = {}) => {
    const [week] = await sentAs(place, more);
    if (!week) throw new Error('Недели нет');
    return week;
  };
  const storyOf = async (place: Place) => {
    const { reports } = await weekOf(place);
    const [story, ...others] = reports.filter(({ made }) => made !== 'app');
    expect(others).toEqual([]);
    return story;
  };
  const company = () => storyOf({ polisId: COMPANY });
  const rowNames = async () =>
    (await company())?.rows?.map(({ goal, polis }) => goal?.name ?? polis.name);
  it('у цели — состояние, задачи, темы и помехи с именами; слов нет', async () => {
    stand.steps.set(FEE, {
      ...{ managerId: VERA, started: { at: DAWN - 20 * DAY, by: VERA } },
    });
    stand.open('Осталась', { goalId: FEE });
    stand.task('Сделана', WEDNESDAY);
    const goal = { projectId: FEE, name: 'Комиссия' };
    const [task] = stand.tasks.splice(0);
    if (task) stand.tasks.push({ ...task, goal });
    stand.work('чек', FEE, WEDNESDAY + 1, LONG);
    stand.report('от школы', '2027-01-07', DAWN - 3 * DAY, { goalId: FEE });
    await gather();
    const vera = { personId: VERA, name: 'Вера' };
    expect(await storyOf({ goalId: FEE })).toEqual({
      ...{ id: weekIdOf({ polisId: SITE, goalId: FEE }, PAST.to), ...PAST },
      ...{ made: 'deeds', at: GATHER, missed: 0 },
      deeds: {
        state: { step: 'started', at: DAWN - 20 * DAY, people: [vera] },
        count: 3,
        tasks: {
          done: [
            {
              ...{ taskId: testUuid('Сделана'), text: 'Сделана' },
              ...{ state: 'done', person: vera, at: WEDNESDAY },
            },
          ],
          open: [
            {
              ...{ taskId: testUuid('Осталась'), text: 'Осталась' },
              ...{ state: 'active', person: vera },
            },
          ],
          ...{ doneTotal: 1, total: 2 },
        },
        topics: [
          {
            ...{ topic: 'чек', text: 'Сделали чек', at: WEDNESDAY + 1 },
            ...{ count: 1, people: [vera] },
          },
        ],
        blockers: [
          {
            ...{ text: expect.stringMatching(/слово…$/), topic: 'чек' },
            ...{ polis: { polisId: SITE, name: 'Сайт' }, goal },
            day: '2027-01-06',
          },
        ],
      },
    } as never);
  });

  it('у проекта — строки целей, счёт и «Текущие»', async () => {
    stand.work('чек', FEE, WEDNESDAY);
    stand.report('о сайте', '2027-01-07', DAWN - 3 * DAY);
    stand.open('Позвонить');
    await gather();
    expect(await storyOf({ polisId: SITE })).toMatchObject({
      standing: { due: '2027-02-01' },
      deeds: {
        goals: [{ goal: { projectId: PAY, name: 'Оплата' }, count: 1 }],
        steps: { started: 1 },
        outside: { count: 1, tasks: { done: 0, open: 1 } },
      },
    });
  });

  it('у проекта с проектами внутри — и их строки, с именами; работа в них — не тишина', async () => {
    const own = { projectId: testUuid('афиша'), name: 'Афиша', polisId: WING };
    stand.deals.push(own);
    stand.work('макет', own.projectId, WEDNESDAY, 'Нет снимков');
    await gather();
    const site = await storyOf({ polisId: SITE });
    expect(site).not.toHaveProperty('quiet');
    expect(site?.deeds).toMatchObject({ steps: { started: 1 } });
    expect(site?.deeds).not.toHaveProperty('blockers');
    const row = {
      polis: { polisId: WING, name: 'Крыло' },
      ...{ goalsTotal: 1, steps: { started: 1 }, blockersTotal: 1 },
      goals: [
        {
          goal: { projectId: own.projectId, name: 'Афиша' },
          ...{ state: { step: 'started', at: expect.any(Number) }, count: 1 },
        },
      ],
    };
    expect(site?.deeds?.projects).toEqual([row] as never);
    // У компании — одной своей, и счёт целей тот же.
    const company = await storyOf({ polisId: COMPANY });
    const rows = company?.rows ?? [];
    const ofWing = rows.filter(({ polis }) => polis.polisId === WING);
    expect(ofWing).toEqual([{ ...row, made: 'deeds' }] as never);
    expect(company?.steps).toEqual({ started: 3 });
  });

  it('имя цели — нынешнее, а состояние — на миг сборки', async () => {
    await gather();
    change(PAY, { name: 'Касса' });
    stand.steps.set(PAY, { closed: { at: GATHER + 1, by: VERA } });
    const { deeds } = (await storyOf({ polisId: SITE })) ?? {};
    expect(deeds?.goals).toMatchObject([
      { goal: { name: 'Касса' }, state: { step: 'started' } },
    ]);
  });

  it('тихая: сказать не о чем, а помеха прежней недели — рядом', async () => {
    stand.work('чек', PAY, WEDNESDAY, 'Нет ключа');
    await gather();
    await gather(GATHER + 7 * DAY);
    const NEXT = { from: '2027-01-11', to: '2027-01-17' };
    for (const place of [{ goalId: PAY }, { polisId: SITE }]) {
      const both = await sentAs(place, { ...PAST, to: NEXT.to });
      const isQuiet = both.map(({ reports: [story] }) => story?.quiet);
      expect(isQuiet as unknown[]).toEqual([undefined, true]);
      expect(both.map(({ carried }) => carried?.length)).toEqual([
        ...[undefined, 1],
      ]);
      const { carried } = await weekOf(place, NEXT);
      expect(carried).toEqual([
        {
          ...{ text: 'Нет ключа', topic: 'чек', day: '2027-01-06' },
          polis: { polisId: SITE, name: 'Сайт' },
          goal: { projectId: PAY, name: 'Оплата' },
        },
      ]);
    }
    expect((await weekOf({ polisId: COMPANY }, NEXT)).carried).toBeUndefined();
  });

  it('две тихие подряд — помеху несём из последней, где были дела; дела были — нет', async () => {
    stand.work('чек', PAY, WEDNESDAY, 'Нет ключа');
    for (const n of [0, 1, 2]) await gather(GATHER + n * 7 * DAY);
    const LAST = { from: '2027-01-18', to: '2027-01-24' };
    const all = await sentAs({ goalId: PAY }, { from: PAST.from, to: LAST.to });
    expect(all.map(({ carried }) => carried?.length)).toEqual([
      ...[undefined, 1, 1],
    ]);
    const carried = async () => (await weekOf({ goalId: PAY }, LAST)).carried;
    expect(await carried()).toHaveLength(1);
    stand.work('другое', PAY, GATHER + 2 * DAY);
    expect(await carried()).toBeUndefined();
  });

  it('тихая не гасит помеху и прежней недели, собранной словами', async () => {
    stand.gathered('Стоим', {
      ...{ goalId: PAY, to: '2027-01-03' },
      blockers: [{ text: 'Нет ключа' }],
    });
    await gather();
    const { carried, reports } = await weekOf({ goalId: PAY });
    expect(reports).toMatchObject([{ made: 'deeds', quiet: true }]);
    expect(carried).toMatchObject([{ text: 'Нет ключа', day: '2027-01-03' }]);
  });

  it('длинную помеху обрываем и рядом с тихой неделей', async () => {
    stand.work('чек', PAY, WEDNESDAY, LONG);
    await gather();
    await gather(GATHER + 7 * DAY);
    const NEXT = { from: '2027-01-11', to: '2027-01-17' };
    const { carried } = await weekOf({ goalId: PAY }, NEXT);
    expect(carried?.[0]?.text).toEndWith('…');
    expect(carried?.[0]?.text.length).toBeLessThanOrEqual(200);
  });

  it('О133: missed — по записям самого отчёта, а не по итогам дней', async () => {
    stand.work('чек', FEE, WEDNESDAY);
    await gather();
    stand.report('опоздал', '2027-01-07', GATHER + 1, { goalId: REFUND });
    const missed = async (place: Place) => (await storyOf(place))?.missed;
    expect(await missed({ goalId: PAY })).toBe(1);
    expect(await missed({ polisId: SITE })).toBe(1);
    expect(await missed({ goalId: FEE })).toBe(0);
  });

  it('прислали после сборки — рядом с собранным, присланное раньше', async () => {
    await gather();
    stand.week('сами', { goalId: PAY }, GATHER + 1);
    const { reports } = await weekOf({ goalId: PAY });
    expect(reports.map(({ made }) => made)).toEqual(['app', 'deeds']);
  });

  describe('у компании', () => {
    const at = expect.any(Number);
    /** Кроме сайта, всё внутри закрыто задолго до недели. */
    const onlySite = () => {
      const closed = { at: DAWN - 20 * DAY, by: VERA };
      stand.steps.set(ADS, { closed });
      for (const id of [SHOP, WING]) {
        const index = stand.polises.findIndex((one) => one.polisId === id);
        const [polis] = stand.polises.splice(index, 1);
        const over = { closed: { basis: 'готово', at: closed.at } };
        if (polis) stand.polises.push({ ...polis, ...over });
      }
    };

    it('строка — из отчёта места: без людей, слов и помех текстом', async () => {
      stand.work('чек', FEE, WEDNESDAY, 'Нет ключа');
      await gather();
      const polisRow = (polisId: string, name: string) => ({
        ...{ polis: { polisId, name }, made: 'deeds', goalsTotal: 0 },
      });
      expect(await company()).toEqual({
        ...{ id: weekIdOf({ polisId: COMPANY }, PAST.to), ...PAST },
        ...{ made: 'rows', at: GATHER, steps: { started: 2 } },
        rows: [
          {
            ...{ ...polisRow(SITE, 'Сайт'), goalsTotal: 1 },
            ...{ due: '2027-02-01', steps: { started: 1 }, blockersTotal: 1 },
            goals: [
              {
                goal: { projectId: PAY, name: 'Оплата' },
                ...{ state: { step: 'started', at }, count: 1 },
              },
            ],
          },
          ...[polisRow(SHOP, 'Витрина'), polisRow(WING, 'Крыло')],
          {
            ...polisRow(COMPANY, 'Мастерская'),
            goal: { projectId: ADS, name: 'Реклама' },
            ...{ state: { step: 'started', at }, count: 0 },
          },
        ],
      } as never);
    });

    it('«Текущие» — свои и подразделения; в other их нет', async () => {
      stand.report('о компании', '2027-01-05', SUNDAY, { polisId: COMPANY });
      stand.report('о зале', '2027-01-06', SUNDAY, { polisId: HALL });
      stand.report('о витрине', '2027-01-06', SUNDAY, { polisId: SHOP });
      stand.report('о сайте', '2027-01-06', SUNDAY);
      stand.task('Полка', WEDNESDAY);
      stand.open('Вывеска', { polisId: HALL });
      const [task] = stand.tasks.splice(0);
      if (task) stand.tasks.push({ ...task, polisId: COMPANY });
      await gather();
      const outside = { count: 3, tasks: { done: 1, open: 1 } };
      const story = await company();
      expect(story?.outside).toEqual(outside);
      expect(story).not.toHaveProperty('other');
      expect(story).not.toHaveProperty('quiet');
      const hall = await storyOf({ polisId: HALL });
      expect(hall).toMatchObject({
        outside: { count: 1, tasks: { done: 0, open: 1 } },
        rows: [{ polis: { name: 'Витрина' }, outside: { count: 1 } }],
      });
    });

    it('задачу закрыли после недели — тогда она ещё открыта; запись позже — не её', async () => {
      const closed = { at: GATHER - HOUR, by: VERA };
      stand.open('Вывеска', { polisId: COMPANY, state: 'done', closed });
      stand.report('потом', '2027-01-11', GATHER, { polisId: COMPANY });
      await gather();
      expect((await company())?.outside).toEqual({
        ...{ count: 0, tasks: { done: 0, open: 1 } },
      });
    });

    it('помеченное без присланного — без строки, записи в other числом', async () => {
      stand.report('о зале', '2027-01-06', SUNDAY, { polisId: HALL });
      stand.report('о витрине', '2027-01-06', SUNDAY, { polisId: SHOP });
      stand.work('чек', PAY, WEDNESDAY, 'Нет ключа');
      await stand.mark(HALL);
      await gather();
      const story = await company();
      expect(await rowNames()).toEqual(['Сайт', 'Крыло', 'Реклама']);
      expect(story?.other).toEqual({ count: 2 });
      // Двигалось, хоть и не рассказано: неделя не тихая.
      stand.works.length = 0;
      await gather(GATHER + 7 * DAY);
      const days = { from: '2027-01-11', to: '2027-01-17' };
      stand.report('снова', '2027-01-12', GATHER + 7 * DAY, { polisId: HALL });
      const [next] = (await weekOf({ polisId: COMPANY }, days)).reports;
      expect(next?.other).toEqual({ count: 1 });
      expect(next).not.toHaveProperty('quiet');
      expect(story).not.toHaveProperty('outside');
    });

    it('ушедшее — в other, а у проекта, откуда ушла цель, — в его строке', async () => {
      const gone = testUuid('ушла');
      const was = { goalId: gone, polisId: COMPANY };
      stand.deals.push({ projectId: gone, name: 'Ушла', polisId: NESTED });
      stand.report('до ухода', '2027-01-05', SUNDAY, was);
      stand.report('из сайта', '2027-01-05', SUNDAY, { ...was, polisId: SITE });
      await gather();
      expect(await company()).toMatchObject({ other: { count: 1 } });
      expect((await company())?.rows?.[0]?.outside).toEqual({ count: 1 });
    });

    it('О подразделении рассказали — оно строка, его «Текущие» — там же', async () => {
      stand.report('о компании', '2027-01-05', SUNDAY, { polisId: COMPANY });
      stand.report('о зале', '2027-01-06', SUNDAY, { polisId: HALL });
      stand.open('Вывеска', { polisId: HALL });
      const polisId = testUuid('ниша');
      const kind = 'department';
      stand.polises.push({ polisId, kind, name: 'Ниша', parentId: HALL });
      stand.report('о нише', '2027-01-06', SUNDAY, { polisId });
      stand.week('зал', { polisId: HALL });
      stand.week('о компании', { polisId: COMPANY });
      await gather();
      expect(await rowNames()).toContain('Зал');
      const story = await company();
      // Сказано только о самом зале: ниша в нём — по-прежнему и у компании.
      expect(story?.outside).toEqual({ count: 2 });
      expect(story).not.toHaveProperty('other');
      // Сам зал о своих «Текущих» говорит и рядом с присланным.
      const hall = await storyOf({ polisId: HALL });
      expect(hall?.outside).toMatchObject({ count: 2, tasks: { open: 1 } });
    });

    /** Записи недели, что не под строками: у каждой — строка её полиса или цели. */
    const beyondRows = async () => {
      const { reports, days } = await weekOf(
        { polisId: COMPANY },
        { entries: true },
      );
      const story = reports.find(({ made }) => made === 'rows');
      const ids = new Set(
        story?.rows?.map(({ goal, polis }) => goal?.projectId ?? polis.polisId),
      );
      const all = days.flatMap(({ entries = [] }) => entries);
      const left = all.filter(
        ({ goal, polis }) =>
          !ids.has(polis.polisId) && !ids.has(goal?.projectId ?? ''),
      );
      const { outside, other } = story ?? {};
      return {
        ...{ all: all.length, left: left.length },
        aside: (outside?.count ?? 0) + (other?.count ?? 0),
      };
    };
    /** По записи на каждое место. */
    const everywhere = () => {
      for (const polisId of [COMPANY, HALL, SHOP, SITE, WING]) {
        stand.report(`о ${polisId}`, '2027-01-06', SUNDAY, { polisId });
      }
    };

    it('рассказали о подразделении и о проекте в нём — две строки', async () => {
      everywhere();
      stand.week('зал', { polisId: HALL });
      await gather();
      const names = ['Сайт', 'Витрина', 'Зал', 'Крыло', 'Реклама'];
      expect(await rowNames()).toEqual(names);
      expect(await beyondRows()).toEqual({ all: 5, left: 1, aside: 1 });
      stand.week('витрина', { polisId: SHOP }, GATHER + 1);
      expect(await rowNames()).toEqual(names);
      const row = (await company())?.rows?.[1];
      expect(row).toMatchObject({ made: 'app', brief: 'витрина' });
      expect(await beyondRows()).toEqual({ all: 5, left: 1, aside: 1 });
    });

    it('рассказали о проекте и о проекте в нём — две строки', async () => {
      everywhere();
      stand.week('сайт');
      stand.week('крыло', { polisId: WING });
      await gather();
      const { rows } = (await company()) ?? {};
      const told = rows?.filter(({ made }) => made === 'app');
      expect(told?.map(({ brief }) => brief)).toEqual(['сайт', 'крыло']);
      expect(await beyondRows()).toEqual({ all: 5, left: 2, aside: 2 });
    });

    it('в рассказанном подразделении проект помечен и молчит — запись в other', async () => {
      everywhere();
      stand.week('зал', { polisId: HALL });
      await stand.mark(SHOP);
      await gather();
      expect(await rowNames()).not.toContain('Витрина');
      expect((await company())?.other).toEqual({ count: 1 });
      expect(await beyondRows()).toEqual({ all: 5, left: 2, aside: 2 });
    });

    it('проект закрыт давно, а записали поздно — строки нет, запись в other', async () => {
      onlySite();
      await gather();
      stand.report('потом', '2027-01-05', GATHER + 1, { polisId: SHOP });
      expect(await rowNames()).toEqual(['Сайт']);
      expect((await company())?.other).toEqual({ count: 1 });
    });

    it('тихая: строки есть, двигаться было нечему; открытая задача её не будит', async () => {
      stand.open('Вывеска', { polisId: COMPANY });
      await gather();
      expect(await company()).toMatchObject({
        ...{ quiet: true, outside: { count: 0 }, at: GATHER },
      });
      stand.report('потом', '2027-01-05', GATHER + 1, { polisId: COMPANY });
      expect(await company()).not.toHaveProperty('quiet');
    });

    it('двигалось хоть одно место — не тихая; прислали — тоже', async () => {
      stand.work('чек', FEE, WEDNESDAY);
      await gather();
      expect(await company()).not.toHaveProperty('quiet');
      expect(await storyOf({ polisId: HALL })).toMatchObject({ quiet: true });
      stand.week('витрина', { polisId: SHOP }, GATHER + 1);
      expect(await storyOf({ polisId: HALL })).not.toHaveProperty('quiet');
    });

    /** Осталась сама компания, с открытой задачей. */
    const alone = () => {
      for (const one of stand.polises.splice(0)) {
        if (one.polisId === COMPANY) stand.polises.push(one);
      }
      stand.open('Вывеска', { polisId: COMPANY });
    };

    /** Сервис стоял две недели: первую из них не собрали и не соберут. */
    const skipped = { from: '2027-01-11', to: '2027-01-17' };
    const skipWeek = async () => {
      await gather();
      expectOk(await stand.run(GATHER + 21 * DAY));
      expectOk(await stand.run(GATHER + 21 * DAY + HOUR));
    };
    const ofSkipped = async () => {
      const { reports } = await weekOf({ polisId: COMPANY }, skipped);
      expect(reports).toMatchObject([{ made: 'rows', rows: [] }]);
      return reports[0];
    };

    it('неделю не собрали, а цель внутри была — тихой не зовём', async () => {
      alone();
      await skipWeek();
      const quietIf = async (ads: object) => {
        const long = { since: { at: DAWN - 20 * DAY } };
        change(ADS, { ...long, closed: undefined, until: undefined, ...ads });
        return (await ofSkipped())?.quiet;
      };
      const closed = (until: object) => ({ closed: true, until });
      expect(await quietIf({})).toBeUndefined();
      expect(await quietIf({ since: undefined })).toBeUndefined();
      // Завели в последний миг недели, закрыли в первый — была.
      const end = DAWN + 7 * DAY;
      expect(await quietIf({ since: { at: end - 1 } })).toBeUndefined();
      expect(await quietIf(closed({ at: DAWN }))).toBeUndefined();
      // Завели позже, закрыли раньше, и записали это потом — не было.
      expect(await quietIf({ since: { at: end } })).toBe(true);
      expect(await quietIf(closed({ at: DAWN - 1 }))).toBe(true);
      const happened = { day: '2027-01-08' };
      expect(await quietIf(closed({ at: end, happened }))).toBe(true);
    });

    it('не собрали, а внутри был проект без своего дела — тоже не тихая', async () => {
      alone();
      change(ADS, { polisId: NESTED });
      const shop = { polisId: SHOP, name: 'Витрина', kind: 'project' };
      stand.polises.push({ ...shop, parentId: COMPANY, since: DAWN - 9 * DAY });
      await skipWeek();
      expect(await ofSkipped()).not.toHaveProperty('quiet');
      // Закрыли до недели — его уже не было.
      const polis = stand.polises.pop();
      const closed = { basis: 'готово', at: DAWN - 1 };
      if (polis) stand.polises.push({ ...polis, closed });
      expect(await ofSkipped()).toHaveProperty('quiet', true);
    });

    it('не собрали, а цель стала проектом после недели — внутри была она', async () => {
      alone();
      change(ADS, { polisId: NESTED });
      const shop = { polisId: SHOP, name: 'Витрина', kind: 'project' };
      const since = DAWN + 8 * DAY;
      stand.polises.push({ ...shop, parentId: COMPANY, since });
      await skipWeek();
      expect(await ofSkipped()).toHaveProperty('quiet', true);
      const deal = { projectId: testUuid('own-shop'), name: 'Витрина' };
      stand.deals.push({
        ...{ ...deal, polisId: SHOP, ownPolisId: SHOP },
        since: { at: DAWN - 20 * DAY },
      });
      expect(await ofSkipped()).not.toHaveProperty('quiet');
    });

    it('проектов и целей нет вовсе — тихая; подразделение, бывшее целью, не в счёт', async () => {
      alone();
      change(ADS, { polisId: NESTED });
      const hall = { polisId: HALL, name: 'Зал', kind: 'department' };
      stand.polises.push({ ...hall, parentId: COMPANY });
      const projectId = testUuid('зал-цель');
      const deal = { projectId, name: 'Зал', polisId: HALL };
      stand.deals.push({ ...deal, ownPolisId: HALL });
      await gather();
      expect(await company()).toMatchObject({ rows: [], quiet: true });
    });

    it('собранного нет, час дня сменили — промежуток по итогам дней', async () => {
      alone();
      change(ADS, { polisId: NESTED });
      for (const day of ['2027-01-04', '2027-01-10']) {
        const at = Date.parse(day) + 5 * HOUR;
        stand.report(day, day, at, { polisId: COMPANY });
      }
      await gather();
      // Закрыты в день смены: после конца недели и до её начала.
      for (const at of [DAWN + 2 * HOUR, DAWN - 7 * DAY + 2 * HOUR]) {
        const closed = { at, by: VERA };
        stand.open(`в ${at}`, { polisId: COMPANY, state: 'done', closed });
      }
      const before = (await company())?.outside;
      expect(before).toEqual({ count: 3, tasks: { done: 1, open: 2 } });
      stand.setHour(9, GATHER + HOUR);
      expect((await company())?.outside).toEqual(before);
    });

    it('строк нет, открыты лишь задачи — отчёт есть, его миг — конец недели', async () => {
      onlySite();
      stand.polises.splice(
        stand.polises.findIndex(({ polisId }) => polisId === SITE),
        1,
      );
      stand.open('Вывеска', { polisId: COMPANY });
      await gather();
      expect(await company()).toMatchObject({ rows: [], at: DAWN });
      stand.report('потом', '2027-01-05', GATHER + 1, { polisId: COMPANY });
      expect(await company()).toMatchObject({ rows: [], at: GATHER + 1 });
    });

    it('сказать нечего вовсе — отчёта нет', async () => {
      onlySite();
      stand.polises.splice(
        stand.polises.findIndex(({ polisId }) => polisId === SITE),
        1,
      );
      await gather();
      expect(await sentAs({ polisId: COMPANY })).toEqual([]);
    });

    it('закрыт раньше или заведён позже, а внутри работали — неделя у него есть, строки нет', async () => {
      const days = { at: DAWN - 20 * DAY };
      const wasNot = async (said: Partial<DealSteps>, own = () => {}) => {
        stand = new DaySummaryJobStand();
        stand.ctx.setNow(GATHER);
        stand.collectedUpTo(DAWN - 7 * DAY);
        const wing = { polisId: WING, name: 'Крыло', kind: 'project' } as const;
        stand.polises.push({ ...wing, parentId: SITE });
        stand.report('о крыле', '2027-01-06', SUNDAY, { polisId: WING });
        stand.steps.set(SITE_DEAL, said);
        for (const id of [PAY, REFUND]) {
          stand.steps.set(id, { closed: { ...days, by: VERA } });
        }
        change(SITE_DEAL, { since: days, ...said, until: said.closed });
        own();
        await gather();
        const { deeds } = (await storyOf({ polisId: SITE })) ?? {};
        expect(deeds?.projects).toMatchObject([{ polis: { name: 'Крыло' } }]);
        return rowNames();
      };
      const closed = { at: DAWN - 10 * DAY, by: VERA };
      expect(await wasNot({ closed })).toEqual(['Крыло']);
      expect(await wasNot({ since: { at: GATHER - 1 } })).toEqual(['Крыло']);
      expect(await wasNot({})).toEqual(['Сайт', 'Крыло']);
      // Записали на него самого или на его цель, закрытую раньше, — строка есть.
      const noted = () => stand.report('о сайте', '2027-01-06', SUNDAY);
      const worked = () => stand.work('чек', PAY, WEDNESDAY);
      for (const own of [noted, worked]) {
        expect(await wasNot({ closed }, own)).toEqual(['Сайт', 'Крыло']);
      }
    });

    it('то же у проекта без дела: закрыт до конца недели — строки нет, открыт — есть', async () => {
      const wing = { polisId: WING, name: 'Крыло', kind: 'project' } as const;
      const rowsWhen = async (closed?: number) => {
        stand = new DaySummaryJobStand();
        stand.ctx.setNow(GATHER);
        stand.collectedUpTo(DAWN - 7 * DAY);
        const shop = { polisId: SHOP, name: 'Витрина', kind: 'project' };
        stand.polises.push(
          { ...shop, parentId: COMPANY, ...(closed && basis(closed)) },
          { ...wing, parentId: SHOP },
        );
        stand.report('о крыле', '2027-01-06', SUNDAY, { polisId: WING });
        await gather();
        const { deeds } = (await storyOf({ polisId: SHOP })) ?? {};
        expect(deeds?.projects?.map(({ polis }) => polis.name)).toEqual([
          'Крыло',
        ]);
        return (await rowNames())?.filter((name) => name !== 'Сайт');
      };
      const basis = (at: number) => ({ closed: { basis: 'готово', at } });
      expect(await rowsWhen()).toEqual(['Витрина', 'Крыло']);
      // Закрыли уже после сборки — прошлой недели это не меняет.
      const shop = stand.polises.find(({ polisId }) => polisId === SHOP);
      Object.assign(shop ?? {}, basis(GATHER + 1));
      expect(await rowNames()).toContain('Витрина');
      expect(await rowsWhen(WEDNESDAY)).toEqual(['Крыло']);
    });

    it('о цели прислали, а завели её позже — строка с состоянием, с каким завели', async () => {
      stand.steps.set(ADS, { since: { at: GATHER - 1 } });
      stand.week('реклама', { polisId: COMPANY, goalId: ADS });
      await gather();
      const { rows, steps } = (await company()) ?? {};
      expect(rows?.find(({ goal }) => goal)).toMatchObject({
        ...{ brief: 'реклама', state: { step: 'started', at: GATHER - 1 } },
      });
      expect(steps).toEqual({ started: 2 });
    });

    it('неделю цели прислали позже — в строке она; состояние — на конец недели', async () => {
      stand.steps.set(ADS, { current: true });
      await gather();
      stand.steps.set(ADS, {
        ...{ current: true, closed: { at: DAWN + DAY, by: VERA } },
      });
      stand.week('реклама', { polisId: COMPANY, goalId: ADS }, GATHER + 1);
      const { rows, steps, at } = (await company()) ?? {};
      expect(at).toBe(GATHER + 1);
      expect(rows?.find(({ goal }) => goal)).toEqual({
        polis: { polisId: COMPANY, name: 'Мастерская' },
        goal: { projectId: ADS, name: 'Реклама' },
        state: { step: 'started', at: expect.any(Number) },
        ...{ current: true, made: 'app', brief: 'реклама' },
      } as never);
      expect(steps).toEqual({ started: 2 });
    });

    it('о цели рассказали, а она стала проектом — его строка, ход не её', async () => {
      const projectId = testUuid('own-shop');
      const deal = { projectId, name: 'Витрина', polisId: SHOP };
      stand.deals.push({ ...deal, ownPolisId: SHOP });
      stand.week('витрина', { polisId: COMPANY, goalId: projectId });
      await gather();
      const { rows, steps } = (await company()) ?? {};
      expect(rows?.filter(({ polis }) => polis.polisId === SHOP)).toEqual([
        {
          polis: { polisId: SHOP, name: 'Витрина' },
          ...{ made: 'app', brief: 'витрина' },
        },
      ] as never);
      expect(steps).toEqual({ started: 2 });
    });

    it('недель несколько — у каждой свои «Текущие»', async () => {
      stand.report('раз', '2027-01-05', SUNDAY, { polisId: COMPANY });
      for (const name of ['два', 'три']) {
        stand.report(name, '2027-01-12', SUNDAY, { polisId: COMPANY });
      }
      await gather();
      await gather(GATHER + 7 * DAY);
      const both = await sentAs({ polisId: COMPANY }, { to: '2027-01-17' });
      const counts = both.map(({ reports: [one] }) => one?.outside?.count);
      expect(counts).toEqual([1, 2]);
    });

    it('час дня потом сменили — промежуток недели прежний', async () => {
      await gather();
      stand.task('Утром', DAWN + 2 * HOUR);
      const [task] = stand.tasks.splice(0);
      if (task) stand.tasks.push({ ...task, polisId: COMPANY });
      stand.setHour(9, GATHER + HOUR);
      // Сделали уже после конца недели — в ней она открыта.
      expect((await company())?.outside).toEqual({
        ...{ count: 0, tasks: { done: 0, open: 1 } },
      });
    });

    it('соседей о ходе дел и задачах спрашиваем раз — и когда есть о чём', async () => {
      const asked = (def: unknown) =>
        stand.projects.received.filter((one) => one.def === def).length;
      const since = async (act: () => Promise<unknown>) => {
        const before = [asked(ListDealStepsUcDef), asked(ListDealTasksUcDef)];
        await act();
        const after = [asked(ListDealStepsUcDef), asked(ListDealTasksUcDef)];
        return after.map((n, i) => n - (before[i] ?? 0));
      };
      await gather();
      const current = { from: '2027-01-11', to: '2027-01-17' };
      expect(await since(company)).toEqual([0, 1]);
      expect(await since(() => storyOf({ polisId: SITE }))).toEqual([0, 0]);
      // Помеха давняя, но компании из дел её рядом не нести: промежуток не читаем.
      stand.gathered('Стоим', {
        ...{ to: '2026-12-27', blockers: [{ text: 'Нет ключа' }] },
      });
      const ofDone = asked(ListDoneTasksUcDef);
      await company();
      expect(asked(ListDoneTasksUcDef) - ofDone).toBe(1);
      const ofNow = () => stand.weeks({ ...current, polisId: COMPANY });
      expect(await since(ofNow)).toEqual([0, 0]);
      stand.week('реклама', { polisId: COMPANY, goalId: ADS }, GATHER + 1);
      expect(await since(company)).toEqual([1, 1]);
    });

    it('присланная цель закрыта до недели — последней и мимо счёта', async () => {
      stand.week('реклама', { polisId: COMPANY, goalId: ADS });
      const closed = { at: DAWN - 10 * DAY, by: VERA };
      stand.steps.set(ADS, { closed });
      await gather();
      const { rows, steps } = (await company()) ?? {};
      expect(rows?.at(-1)).toMatchObject({
        ...{ made: 'app', state: { step: 'accepted', earlier: true } },
      });
      expect(rows?.at(-1)?.state).not.toHaveProperty('people');
      expect(steps).toEqual({ started: 1 });
    });

    it('строк больше тридцати, целей в строке больше десяти — остальное числом', async () => {
      for (let n = 0; n < 32; n += 1) {
        const projectId = testUuid(`goal-${n}`);
        const polisId = n < 20 ? SITE : SHOP;
        stand.deals.push({ projectId, name: `Цель ${n}`, polisId });
        const own = testUuid(`own-${n}`);
        stand.deals.push({ projectId: own, name: `Дело ${n}`, polisId: HALL });
      }
      await gather();
      const { rows, moreRows, steps } = (await company()) ?? {};
      expect([rows?.length, moreRows]).toEqual([30, 6]);
      expect(rows?.[0]).toMatchObject({ goalsTotal: 21, moreGoals: 11 });
      expect(rows?.[0]?.goals).toHaveLength(10);
      expect(steps).toEqual({ started: 66 });
    });

    it('прежние недели рядом с новой — как были; соседей о них не спрашиваем', async () => {
      stand.gathered('Прежняя', { to: '2027-01-03' });
      const was = { day: '2026-12-29', at: DAWN - 12 * DAY };
      stand.report('прежде', was.day, was.at, { polisId: COMPANY });
      stand.report('теперь', '2027-01-05', SUNDAY, { polisId: COMPANY });
      const OLD = { from: '2026-12-28', to: '2027-01-03' };
      const asked = (def: unknown) =>
        stand.projects.received.filter((one) => one.def === def).length;
      const askedBoth = () => [
        ...[asked(ListDealStepsUcDef), asked(ListDealTasksUcDef)],
      ];
      const before = await sentAs({ polisId: COMPANY }, OLD);
      await gather();
      const since = askedBoth();
      expect(await sentAs({ polisId: COMPANY }, OLD)).toEqual(before);
      expect(askedBoth()).toEqual(since);
      const both = await sentAs(
        { polisId: COMPANY },
        { from: OLD.from, to: PAST.to },
      );
      const stories = both.map(({ reports: [story] }) => story);
      expect(stories).toMatchObject([
        { rows: [{ made: 'model', brief: 'Прежняя' }], other: { count: 1 } },
        { rows: [{ made: 'deeds' }, {}, {}, {}], outside: { count: 1 } },
      ]);
      expect(stories[0]).not.toHaveProperty('outside');
      expect(stories[0]).not.toHaveProperty('steps');
    });
  });
});
