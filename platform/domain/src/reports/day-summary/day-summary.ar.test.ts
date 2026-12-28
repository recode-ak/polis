import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import { DaySummaryAr } from './day-summary.ar';

const [SUMMARY, POLIS, GOAL, REPORT] = [
  testUuid('summary'),
  testUuid('polis'),
  testUuid('goal'),
  testUuid('report'),
] as const;
/** 5:00 по Asia/Oral 11 и 12 января 2027. */
const [FROM, TO] = [Date.UTC(2027, 0, 11), Date.UTC(2027, 0, 12)];

const created = (made: 'model' | 'record') =>
  expectOk(
    DaySummaryAr.create(
      {
        uuid: SUMMARY,
        place: {
          ...{ polisId: POLIS, goalId: GOAL, kind: 'goal', name: 'Оплата' },
          standing: { due: '2027-01-20', accepted: 3, total: 5 },
        },
        window: { from: FROM, to: TO, hour: 5, timeZone: 'Asia/Oral' },
        summary: {
          ...{ text: 'Сделали', made, people: [], blockers: [] },
          entered: [{ kind: 'report', id: REPORT }],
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

  it('составлен без модели — её имени нет', () => {
    expect(created('record').view().model).toBeUndefined();
  });
});
