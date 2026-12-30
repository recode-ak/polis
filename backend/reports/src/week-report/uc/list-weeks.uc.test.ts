import { beforeEach, describe, expect, it } from 'bun:test';
import { ListDoneTasksUcDef } from '@polis/domain/projects/contract';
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
    stand.isWeekRetold = true;
    stand.collectedUpTo(DAWN - 7 * DAY);
    for (const day of [1, 2, 3]) {
      stand.work(`день ${day}`, PAY, DAWN - day * DAY + HOUR);
    }
    for (const day of [6, 5, 4, 3, 2, 1, 0]) await stand.run(DAWN - day * DAY);
    await stand.run(GATHER);
    const missed = async (place: Place) => {
      const [story] = (await past(place)).reports;
      return [story?.words?.text, story?.missed];
    };
    expect(await missed({ goalId: PAY })).toEqual(['Неделя: Оплата', 0]);
    expect(await missed({ polisId: SITE })).toEqual(['Неделя: Сайт', 0]);
    stand.report('опоздал', '2027-01-07', GATHER + 1, { goalId: PAY });
    stand.report('чужой день', '2027-01-11', GATHER + 1, { goalId: PAY });
    expect(await missed({ goalId: PAY })).toEqual(['Неделя: Оплата', 1]);
    expect(await missed({ polisId: SITE })).toEqual(['Неделя: Сайт', 1]);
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
    const topic = (name: string, topic: string) => {
      const work = stand.works.find((one) => one.workId === testUuid(name));
      Object.assign(work?.text ?? {}, { topic });
    };
    stand.collectedUpTo(DAWN - 7 * DAY);
    const at = (day: number) => DAWN - day * DAY + HOUR;
    for (let n = 0; n < 6; n += 1)
      stand.work(`п${n}`, own, at(3) + n, `Мешает ${n}`);
    stand.work('снято', own, at(4), 'Сломан станок');
    topic('снято', 'станок');
    stand.work('починили', own, at(2));
    topic('починили', 'Станок');
    stand.work('сайт', PAY, at(3), 'Нет ключа');
    for (const day of [6, 5, 4, 3, 2, 1, 0]) await stand.run(DAWN - day * DAY);
    await stand.run(GATHER);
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
