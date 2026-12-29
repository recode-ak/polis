import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import { DaySummaryAr } from './day-summary.ar';
import type { Blocker, ComposedSummary } from './day-summary.state';
import { rankedBlockers } from './summary-blockers';
import { type DayRecord, type Place, PlaceTree } from './summary-place';

const [SUMMARY, POLIS, GOAL, REPORT] = [
  testUuid('summary'),
  testUuid('polis'),
  testUuid('goal'),
  testUuid('report'),
] as const;
/** 5:00 по Asia/Oral 11 и 12 января 2027. */
const [FROM, TO] = [Date.UTC(2027, 0, 11), Date.UTC(2027, 0, 12)];

const goal: Place = {
  ...{ polisId: POLIS, goalId: GOAL, kind: 'goal', name: 'Оплата' },
  standing: { due: '2027-01-20', accepted: 3, total: 5 },
};
const company: Place = { polisId: POLIS, kind: 'company', name: 'Школа' };

const created = (
  made: 'model' | 'record',
  said: Partial<ComposedSummary> = {},
  place = goal,
) =>
  expectOk(
    DaySummaryAr.create(
      {
        ...{ uuid: SUMMARY, place },
        window: { from: FROM, to: TO, hour: 5, timeZone: 'Asia/Oral' },
        summary: {
          ...{ text: 'Сделали', made, people: [], blockers: [] },
          entered: [{ kind: 'report', id: REPORT }],
          ...said,
        },
        model: 'deepseek',
      },
      TO + 1,
    ),
  );

describe('DaySummaryAr', () => {
  it('помнит место, день, промежуток, слова и что вошло', () => {
    const summary = created('model');
    expect(summary.view()).toMatchObject({
      ...{ polisId: POLIS, goalId: GOAL, day: '2027-01-11' },
      ...{ from: FROM, to: TO, timeZone: 'Asia/Oral', made: 'model' },
      ...{ model: 'deepseek', standing: { due: '2027-01-20', accepted: 3 } },
      words: { text: 'Сделали', people: [], blockers: [] },
    });
    expect(summary.composed().entered).toEqual([
      { kind: 'report', id: REPORT },
    ]);
    expect(summary.pullEvents()).toEqual([]);
  });

  it('минуты помнит, показывает и отдаёт уровнем выше; не назвал никто — их нет', () => {
    const summary = created('model', { minutes: 120 });
    expect(summary.view().minutes).toBe(120);
    expect(summary.details().minutes).toBe(120);
    expect(summary.composed().minutes).toBe(120);
    expect(created('model').composed().minutes).toBeUndefined();
  });

  it('составлен без модели — её имени нет', () => {
    expect(created('record').view().model).toBeUndefined();
  });
});

describe('DaySummaryAr — что видно', () => {
  const blocker = (name: string, at: number, isCleared = false): Blocker => ({
    ...{ polisId: POLIS, goalId: testUuid(name), text: `Нет ${name}`, at },
    ...(isCleared && { maybeCleared: { kind: 'work', id: REPORT } }),
  });
  const shownOf = (blockers: Blocker[], place?: Place) => {
    const ranked = rankedBlockers(blockers);
    const said = created('model', { blockers: ranked }, place).details();
    return { ...said, shown: said.blockers.map(({ text }) => text) };
  };
  const live = (count: number) =>
    Array.from({ length: count }, (_, i) => blocker(`ключа ${i}`, i));

  it('О77: пять живых и помеченная — видны живые; четыре и две — четыре и одна', () => {
    const five = shownOf([blocker('чека', 9, true), ...live(5)], company);
    expect(five.shown).toHaveLength(5);
    expect(five.blockers.some((b) => b.maybeCleared)).toBe(false);
    expect(five.moreBlockers).toBe(1);

    const marked = [blocker('чека', 9, true), blocker('кассы', 8, true)];
    const four = shownOf([...marked, ...live(4)], company);
    expect(four.shown.at(-1)).toBe('Нет чека');
    expect(four.blockers.filter((b) => b.maybeCleared)).toHaveLength(1);
    expect(four.moreBlockers).toBe(1);
  });

  it('О70: в шумной цели семь помех, в тихой одна — тихая видна, ещё три числом', () => {
    const noisy = live(7).map((b) => ({ ...b, goalId: GOAL }));
    const { shown, moreBlockers } = shownOf(
      [...noisy, blocker('тихой', 0)],
      company,
    );
    expect(shown).toHaveLength(5);
    expect(shown).toContain('Нет тихой');
    expect(moreBlockers).toBe(3);
  });

  it('у цели видно двадцать; поместились все — числа нет', () => {
    expect(shownOf(live(21)).moreBlockers).toBe(1);
    expect(shownOf(live(20)).moreBlockers).toBeUndefined();
  });
});

describe('DaySummaryAr — не вошедшие', () => {
  const INNER = testUuid('inner');
  const tree = new PlaceTree([
    company,
    { ...goal, parentId: POLIS },
    { polisId: INNER, kind: 'project', name: 'Поток', parentId: POLIS },
  ]);
  const record = (id: string, at: { polisId: string; goalId?: string }) =>
    ({
      kind: 'work',
      id: testUuid(id),
      at: FROM,
      text: id,
      ...at,
    }) as DayRecord;
  const records = [
    record('report', { polisId: POLIS, goalId: GOAL }),
    record('поздняя', { polisId: POLIS, goalId: GOAL }),
    record('изнутри', { polisId: INNER }),
  ];
  const missedOf = (summary: DaySummaryAr, place: Place) =>
    summary.missed(records, tree, place).map(({ text }) => text);

  it('О51: не вошла у места и у того, кто над ним; вошедшей нет', () => {
    expect(missedOf(created('model'), goal)).toEqual(['поздняя']);
    const above = created('model', {}, company);
    expect(missedOf(above, company)).toEqual(['поздняя', 'изнутри']);
  });

  it('рассказало приложение — записи полисов внутри не считаются', () => {
    const told = created('model', { alone: true }, company);
    expect(missedOf(told, company)).toEqual(['поздняя']);
  });
});
