import { describe, expect, it } from 'bun:test';
import type { DeedTask, GoalRow, PlaceDeeds } from './deeds.state';
import { shownDeeds, shownRow } from './shown-deeds';

const many = <T>(count: number, of: (n: number) => T): T[] =>
  Array.from({ length: count }, (_, n) => of(n));
const task = (n: number, state: DeedTask['state']): DeedTask => ({
  ...{ taskId: `t${n}`, text: `Задача ${n}`, state },
});
const goal = (n: number): GoalRow => ({
  ...{ goalId: `g${n}`, state: { step: 'started', at: n }, count: 0 },
});
const LONG = 'слово '.repeat(60);

const full = (count: number): PlaceDeeds => ({
  count: 40,
  goalsTotal: 50,
  tasks: {
    done: many(count, (n) => task(n, 'done')),
    open: many(count, (n) => task(n, 'open')),
    ...{ doneTotal: 90, total: 120 },
  },
  topics: many(count, (n) => ({ topic: `${n}`, text: LONG, at: n, count: 1 })),
  goals: many(count, goal),
  blockers: many(count, (n) => ({
    ...{ polisId: 'p', topic: `${n}`, text: LONG, day: '2027-01-08' },
  })),
});

describe('shownDeeds: пределы показа', () => {
  it('сделанных — последние десять, открытых — первые; остальное числом', () => {
    const { tasks } = shownDeeds(full(13));
    expect(tasks?.done?.map(({ taskId }) => taskId)).toEqual(
      many(10, (n) => `t${n + 3}`),
    );
    expect(tasks?.open?.map(({ taskId }) => taskId)).toEqual(
      many(10, (n) => `t${n}`),
    );
    expect(tasks).toMatchObject({
      ...{ moreDone: 3, moreOpen: 3, doneTotal: 90, total: 120 },
    });
  });

  it('тем и помех — первые пять, целей — двадцать', () => {
    const shown = shownDeeds(full(23));
    expect(shown.topics?.map(({ topic }) => topic)).toEqual(
      many(5, (n) => `${n}`),
    );
    expect(shown.blockers?.map(({ topic }) => topic)).toEqual(
      many(5, (n) => `${n}`),
    );
    expect(shown.goals?.map(({ goalId }) => goalId)).toEqual(
      many(20, (n) => `g${n}`),
    );
    expect(shown).toMatchObject({
      ...{ moreTopics: 18, moreBlockers: 18, moreGoals: 3 },
    });
  });

  it('тема и помеха длиннее двухсот знаков — по слову, с многоточием', () => {
    const { topics, blockers } = shownDeeds(full(1));
    for (const text of [topics?.[0]?.text, blockers?.[0]?.text]) {
      expect(text).toEndWith('слово…');
      expect([...(text ?? '')].length).toBeLessThanOrEqual(200);
    }
  });

  it('поместилось всё — чисел нет; пустого списка задач тоже', () => {
    const { moreTopics, moreGoals, moreBlockers } = shownDeeds(full(5));
    expect([moreTopics, moreGoals, moreBlockers]).toEqual([
      ...[undefined, undefined, undefined],
    ]);
    const none = { done: [], open: [], doneTotal: 2, total: 2 };
    expect<object>(shownDeeds({ tasks: none })).toEqual({
      tasks: { doneTotal: 2, total: 2 },
    });
    expect<object>(shownDeeds({})).toEqual({});
  });

  it('число записей остаётся; нужное лишь строке — нет', () => {
    const shown = shownDeeds({ count: 0, goalsTotal: 2, current: true });
    expect<object>(shown).toEqual({ count: 0 });
  });
});

describe('shownRow: строка проекта', () => {
  it('целей — десять, остальные числом; прочее — как есть', () => {
    const row = { polisId: 'p', goalsTotal: 12, goals: many(12, goal) };
    const shown = shownRow(row);
    expect(shown.goals).toHaveLength(10);
    expect(shown).toMatchObject({ polisId: 'p', goalsTotal: 12, moreGoals: 2 });
    expect<object>(shownRow({ polisId: 'p', goalsTotal: 0 })).toEqual({
      ...{ polisId: 'p', goalsTotal: 0 },
    });
  });
});
