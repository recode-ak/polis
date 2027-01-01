import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
import { DaySummaryAr } from './day-summary.ar';
import {
  type Blocker,
  type ComposedSummary,
  DaySummaryState,
} from './day-summary.state';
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

const WORDS = { text: 'Сделали', people: [], blockers: [] };
const created = (said: Partial<ComposedSummary> = {}, place = goal) =>
  expectOk(
    DaySummaryAr.create(
      {
        ...{ uuid: SUMMARY, place },
        window: { from: FROM, to: TO, hour: 5, timeZone: 'Asia/Oral' },
        summary: {
          ...{ made: 'app', words: WORDS },
          entered: [{ kind: 'report', id: REPORT }],
          ...said,
        },
      },
      TO + 1,
    ),
  );

describe('DaySummaryAr', () => {
  it('помнит место, день, промежуток, слова и что вошло', () => {
    const summary = created();
    expect(summary.view()).toMatchObject({
      ...{ polisId: POLIS, goalId: GOAL, day: '2027-01-11' },
      ...{ from: FROM, to: TO, timeZone: 'Asia/Oral', made: 'app' },
      ...{ standing: { due: '2027-01-20', accepted: 3 } },
      words: WORDS,
    });
    expect(summary.composed().entered).toEqual([
      { kind: 'report', id: REPORT },
    ]);
    expect(summary.pullEvents()).toEqual([]);
  });

  it('минуты помнит, показывает и отдаёт уровнем выше; не назвал никто — их нет', () => {
    const summary = created({ minutes: 120 });
    expect(summary.view().minutes).toBe(120);
    expect(summary.details().minutes).toBe(120);
    expect(summary.composed().minutes).toBe(120);
    expect(created().composed().minutes).toBeUndefined();
  });

  it('из дел — помнит и показывает их, слов нет; сказать нечего — нет ничего', () => {
    const topic = { topic: 'Чеки', text: 'Сверили', at: FROM, count: 1 };
    const deeds = { topics: [topic] };
    const made = { made: 'deeds', words: undefined, deeds } as const;
    const summary = created(made);
    expect(summary.details()).toMatchObject({ made: 'deeds', deeds });
    expect(summary.details().words).toBeUndefined();
    const none = created({ made: 'none', words: undefined }).details();
    expect([none.words, none.deeds]).toEqual([undefined, undefined]);
  });

  it('слова и дела вместе не бывают, а без обоих — только «не прислано»', () => {
    const isRead = (said: object) =>
      v.safeParse(DaySummaryState, { ...created().view(), ...said }).success;
    const [words, deeds] = [WORDS, { count: 1 }];
    expect(isRead({ words, deeds: undefined })).toBe(true);
    expect(isRead({ words: undefined, deeds })).toBe(true);
    expect(isRead({ words, deeds })).toBe(false);
    expect(isRead({ words: undefined, deeds: undefined })).toBe(false);
    const made = 'none';
    expect(isRead({ made, words: undefined, deeds: undefined })).toBe(true);
    // У прежних в тексте «Данных нет».
    expect(isRead({ made, words, deeds: undefined })).toBe(true);
  });
});

describe('DaySummaryAr — что видно', () => {
  const blocker = (name: string, at: number, isCleared = false): Blocker => ({
    ...{ polisId: POLIS, goalId: testUuid(name), text: `Нет ${name}`, at },
    ...(isCleared && { maybeCleared: { kind: 'work', id: REPORT } }),
  });
  const shownOf = (blockers: Blocker[], place?: Place) => {
    const ranked = rankedBlockers(blockers);
    const words = { ...WORDS, blockers: ranked };
    const { blockers: seen = [], moreBlockers } =
      created({ words }, place).details().words ?? {};
    return { ...{ blockers: seen, moreBlockers }, shown: seen.map(textOf) };
  };
  const textOf = ({ text }: Blocker) => text;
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
    expect(missedOf(created(), goal)).toEqual(['поздняя']);
    const above = created({}, company);
    expect(missedOf(above, company)).toEqual(['поздняя', 'изнутри']);
  });

  it('рассказало приложение — записи полисов внутри не считаются', () => {
    const told = created({ alone: true }, company);
    expect(missedOf(told, company)).toEqual(['поздняя']);
  });
});
