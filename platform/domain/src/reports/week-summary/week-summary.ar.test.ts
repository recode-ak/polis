import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import {
  type DayRecord,
  type Place,
  PlaceTree,
} from '../day-summary/summary-place';
import type { ComposedWeek } from './summary-week';
import { WeekSummaryAr } from './week-summary.ar';
import type { WeekBlocker } from './week-summary.state';

const [WEEK, SITE, PAY, DAY_1, DAY_3, SENT, ENTRY] = [
  ...['week', 'site', 'pay', 'day-1', 'day-3', 'sent', 'entry'].map(testUuid),
] as [string, string, string, string, string, string, string];
/** 5:00 по Asia/Oral 11 и 18 января 2027. */
const [START, END] = [Date.UTC(2027, 0, 11), Date.UTC(2027, 0, 18)];

const site: Place = { polisId: SITE, kind: 'project', name: 'Сайт' };
const pay: Place = {
  ...{ polisId: SITE, goalId: PAY, kind: 'goal', name: 'Оплата' },
  ...{ parentId: SITE, standing: { due: '2027-01-20', accepted: 3, total: 5 } },
};
const blocker = (name: string, isCleared = false): WeekBlocker => ({
  ...{ polisId: SITE, goalId: PAY, text: `Нет ${name}`, at: START },
  day: '2027-01-11',
  ...(isCleared && { maybeCleared: { day: '2027-01-13' } }),
});
const blockers = (count: number) =>
  Array.from({ length: count }, (_, i) => blocker(`ключа ${i}`));

const created = (said: Partial<ComposedWeek> = {}, place = pay) =>
  expectOk(
    WeekSummaryAr.create(
      {
        ...{ uuid: WEEK, place, model: 'deepseek' },
        week: { from: '2027-01-11', to: '2027-01-17' },
        period: { from: START, to: END, timeZone: 'Asia/Oral' },
        report: {
          ...{ made: 'model', text: 'Сделали', blockers: [] },
          ...{ days: [DAY_1, DAY_3], weeks: [SENT] },
          ...said,
        },
      },
      END + 1,
    ),
  );

describe('WeekSummaryAr', () => {
  it('помнит место, дни и миги, слова, срок и счёт, что вошло', () => {
    const summary = created({ blockers: [blocker('чека', true)] });
    expect(summary.view()).toMatchObject({
      ...{ polisId: SITE, goalId: PAY, from: '2027-01-11', to: '2027-01-17' },
      ...{ startsAt: START, endsAt: END, timeZone: 'Asia/Oral' },
      ...{ made: 'model', model: 'deepseek', standing: pay.standing },
      ...{ days: [DAY_1, DAY_3], weeks: [SENT] },
      words: { text: 'Сделали', blockers: [{ text: 'Нет чека' }] },
    });
    expect(summary.pullEvents()).toEqual([]);
    expect(summary.details()).toMatchObject({ at: END + 1, text: 'Сделали' });
  });

  it('составлен без модели — её имени нет', () => {
    for (const made of ['day', 'list'] as const) {
      expect(created({ made }).view().model).toBeUndefined();
    }
  });

  it('у цели видно двадцать помех, у проекта пять; остальные числом', () => {
    const shown = (count: number, place = pay) => {
      const about = created({ blockers: blockers(count) }, place).details();
      return [about.blockers.length, about.moreBlockers];
    };
    expect(shown(21)).toEqual([20, 1]);
    expect(shown(20)).toEqual([20, undefined]);
    expect(shown(7, site)).toEqual([5, 2]);
  });

  it('живые помехи — все, и те, что не видны', () => {
    const some = [...blockers(21), blocker('чека', true)];
    expect(created({ blockers: some }).liveBlockers).toEqual(blockers(21));
  });

  it('не вошли записи недели, что стоят здесь и внутри, а в днях их нет', () => {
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
    const entered = [{ kind: 'work' as const, id: ENTRY }];
    const missed = (summary: WeekSummaryAr, place: Place) =>
      summary.missed(records, entered, tree, place).map(({ id }) => id);
    expect(missed(created(), pay)).toEqual(['поздняя']);
    expect(missed(created({}, site), site)).toEqual(['поздняя', 'своя']);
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
    const missed = created({}, site).missed([record], [], tree, site);
    expect(missed.map(({ id }) => id)).toEqual([late]);
  });
});
