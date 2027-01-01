import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import {
  type DayRecord,
  type Place,
  PlaceTree,
} from '../day-summary/summary-place';
import type { PlaceDeeds } from '../deeds/deeds.state';
import { WeekSummaryAr } from './week-summary.ar';
import type { WeekBlocker, WeekSummaryState } from './week-summary.state';

const [WEEK, SITE, PAY, DAY_1, SENT, ENTRY] = [
  ...['week', 'site', 'pay', 'day-1', 'sent', 'entry'].map(testUuid),
] as [string, string, string, string, string, string];
/** 5:00 по Asia/Oral 11 и 18 января 2027. */
const [START, END] = [Date.UTC(2027, 0, 11), Date.UTC(2027, 0, 18)];

const site: Place = { polisId: SITE, kind: 'project', name: 'Сайт' };
const pay: Place = {
  ...{ polisId: SITE, goalId: PAY, kind: 'goal', name: 'Оплата' },
  ...{ parentId: SITE, standing: { due: '2027-01-20', accepted: 3, total: 5 } },
};
const entry = { kind: 'work' as const, id: ENTRY };
const deeds: PlaceDeeds = {
  state: { step: 'started', at: START },
  ...{ goalsTotal: 0, count: 1 },
  topics: [{ topic: 'Чеки', text: 'Сверили', at: START, count: 1 }],
  blockers: [
    { polisId: SITE, goalId: PAY, text: 'Нет кассы', day: '2027-01-12' },
  ],
};

const created = (place = pay, quiet = false) =>
  expectOk(
    WeekSummaryAr.create(
      {
        ...{ uuid: WEEK, place, deeds, entered: [entry], quiet },
        week: { from: '2027-01-11', to: '2027-01-17' },
        period: { from: START, to: END, timeZone: 'Asia/Oral' },
      },
      END + 1,
    ),
  );

/** Собранная до дел: словами, из итогов дней. */
const before = (
  blockers: WeekBlocker[] = [],
  said: Partial<WeekSummaryState> = {},
  place = pay,
) => {
  const {
    deeds: _,
    entered: _entered,
    quiet: _quiet,
    ...rest
  } = created(place).snapshot();
  return WeekSummaryAr.restore({
    ...{ ...rest, made: 'model', model: 'deepseek' },
    words: { text: 'Сделали', blockers },
    ...{ days: [DAY_1], weeks: [SENT], ...said },
  });
};
const blocker = (name: string, isCleared = false): WeekBlocker => ({
  ...{ polisId: SITE, goalId: PAY, text: `Нет ${name}`, at: START },
  day: '2027-01-11',
  ...(isCleared && { maybeCleared: { day: '2027-01-13' } }),
});
const blockers = (count: number) =>
  Array.from({ length: count }, (_, i) => blocker(`ключа ${i}`));

describe('WeekSummaryAr: неделя из дел', () => {
  it('помнит место, дни и миги, структуру, срок и счёт, что вошло; дней и слов нет', () => {
    const week = created();
    expect(week.view()).toMatchObject({
      ...{ polisId: SITE, goalId: PAY, from: '2027-01-11', to: '2027-01-17' },
      ...{ startsAt: START, endsAt: END, timeZone: 'Asia/Oral' },
      ...{ made: 'deeds', standing: pay.standing, deeds, entered: [entry] },
      ...{ days: [], weeks: [] },
    });
    expect(week.view().words).toBeUndefined();
    expect(week.view().model).toBeUndefined();
    expect(week.pullEvents()).toEqual([]);
    expect(week.details()).toMatchObject({
      ...{ id: WEEK, made: 'deeds', at: END + 1, deeds },
      standing: pay.standing,
    });
    expect(week.details().words).toBeUndefined();
  });

  it('тихая — с признаком, прочая — без него', () => {
    expect(created(pay, true).isQuiet).toBe(true);
    expect(created(pay, true).details().quiet).toBe(true);
    expect(created().isQuiet).toBe(false);
    expect(created().details().quiet).toBeUndefined();
    expect(before().isQuiet).toBe(false);
  });

  it('живые помехи и вошедшие записи — свои', () => {
    expect(created().liveBlockers).toEqual(deeds.blockers ?? []);
    expect(created().entered).toEqual([entry]);
  });
});

describe('WeekSummaryAr: прежняя неделя, словами', () => {
  it('читается как была: слова, помехи, модель, дни и присланные', () => {
    const week = before([blocker('чека', true)]);
    expect(week.view()).toMatchObject({
      ...{ made: 'model', model: 'deepseek', days: [DAY_1], weeks: [SENT] },
      words: { text: 'Сделали', blockers: [{ text: 'Нет чека' }] },
    });
    expect(week.entered).toBeUndefined();
    expect(week.details().words?.text).toBe('Сделали');
    expect(week.details().deeds).toBeUndefined();
  });

  it('у цели видно двадцать помех, у проекта пять; остальные числом', () => {
    const shown = (count: number, place = pay) => {
      const { words } = before(blockers(count), {}, place).details();
      return [words?.blockers.length, words?.moreBlockers];
    };
    expect(shown(21)).toEqual([20, 1]);
    expect(shown(20)).toEqual([20, undefined]);
    expect(shown(7, site)).toEqual([5, 2]);
  });

  it('живые помехи — все, и те, что не видны', () => {
    const some = [...blockers(21), blocker('чека', true)];
    expect(before(some).liveBlockers).toEqual(blockers(21));
  });
});

it('запись — или слова, или дела: ни того, ни другого и оба сразу не читаются', () => {
  const both = { words: { text: 'Сделали', blockers: [] } };
  const { deeds: _, ...neither } = created().snapshot();
  expect(() => WeekSummaryAr.restore(neither as never)).toThrow();
  expect(() =>
    WeekSummaryAr.restore({ ...created().snapshot(), ...both }),
  ).toThrow();
});

describe('WeekSummaryAr: чего в неделе нет', () => {
  it('не вошли записи недели, что стоят здесь и внутри, а в ней их нет', () => {
    const tree = new PlaceTree([site, pay]);
    const record = (id: string, goalId?: string) =>
      ({
        kind: 'work',
        id,
        polisId: SITE,
        goalId,
        at: START,
        text: id,
      }) as DayRecord;
    const records = [
      record(ENTRY, PAY),
      record('поздняя', PAY),
      record('своя'),
    ];
    const missed = (summary: WeekSummaryAr, place: Place) =>
      summary.missed(records, [entry], tree, place).map(({ id }) => id);
    expect(missed(created(), pay)).toEqual(['поздняя']);
    expect(missed(created(site), site)).toEqual(['поздняя', 'своя']);
  });

  it('у проекта не вошло и записанное в полисе внутри него', () => {
    const [stream, late] = [testUuid('stream'), testUuid('late')];
    const inner: Place = {
      ...{ polisId: stream, parentId: SITE, kind: 'project', name: 'Поток' },
    };
    const record: DayRecord = {
      ...{ kind: 'work', id: late, polisId: stream, at: START, text: 'Чек' },
    };
    const tree = new PlaceTree([site, inner]);
    const missed = created(site).missed([record], [], tree, site);
    expect(missed.map(({ id }) => id)).toEqual([late]);
  });
});
