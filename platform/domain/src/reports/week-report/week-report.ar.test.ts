import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  GOAL,
  OLEG,
  POLIS,
  REPORT,
  SCHOOL,
  T0,
  T1,
  T2,
  VERA,
} from '../report/report.fixture';
import { type CreateWeekReport, WeekReportAr } from './week-report.ar';
import { aboutWeek, weekBySchool } from './week-report.fixture';

const wordsOf = (week: WeekReportAr) => week.snapshot().words;

describe('WeekReportAr.create', () => {
  it('место, дни, о ком, приложение, слова и миг записи; событий нет', () => {
    const week = weekBySchool();
    expect(week.snapshot()).toEqual({
      ...{ uuid: REPORT, polisId: POLIS, goalId: GOAL, personId: VERA },
      ...{ from: '2027-01-04', to: '2027-01-10', app: SCHOOL.app, at: T0 },
      words: { text: 'Сдала макет', at: T0 },
      ...{ createdAt: T0, updatedAt: T0, version: 0 },
    });
    expect(week.pullEvents()).toEqual([]);
  });

  it('к самому полису — ни цели, ни человека', () => {
    const { goalId: _, personId: __, ...said } = aboutWeek;
    const row = weekBySchool(said).snapshot();
    expect(row).not.toHaveProperty('goalId');
    expect(row).not.toHaveProperty('personId');
    expect(WeekReportAr.restore(row).snapshot()).toEqual(row);
  });
});

describe('WeekReportAr.ensureSame: повтор', () => {
  it('всё то же — повтор', () => {
    expectOk(weekBySchool().ensureSame({ ...aboutWeek }, SCHOOL));
  });

  it.each<[string, Partial<CreateWeekReport>]>([
    ['полис', { polisId: testUuid('other') }],
    ['цель', { goalId: testUuid('other') }],
    ['человек', { personId: OLEG }],
    ['человек не назван', { personId: undefined }],
    ['первый день', { from: '2027-01-05' }],
    ['последний день', { to: '2027-01-09' }],
    ['текст', { text: 'Сдала' }],
  ])('О120: другое — %s: REPORT_ID_TAKEN', (_, part) => {
    const res = weekBySchool().ensureSame({ ...aboutWeek, ...part }, SCHOOL);
    expect(expectErr(res, 'REPORT_ID_TAKEN').payload).toEqual({
      reportId: REPORT,
    });
  });

  it('записало другое приложение — REPORT_ID_TAKEN', () => {
    const res = weekBySchool().ensureSame(aboutWeek, { app: 'u7-dev' });
    expectErr(res, 'REPORT_ID_TAKEN');
  });

  it('после правки прежние слова — уже другое; О123: стёртая — REPORT_ERASED', () => {
    const week = weekBySchool();
    expectOk(week.revise({ text: 'Приняли' }, T1));
    expectOk(week.ensureSame({ ...aboutWeek, text: 'Приняли' }, SCHOOL));
    expectErr(week.ensureSame(aboutWeek, SCHOOL), 'REPORT_ID_TAKEN');
    expectOk(week.erase(T2));
    expectErr(week.ensureSame(aboutWeek, SCHOOL), 'REPORT_ERASED');
  });
});

describe('WeekReportAr: правка и стирание', () => {
  it('две правки — прежние редакции по порядку; миг записи прежний', () => {
    const week = weekBySchool();
    expectOk(week.revise({ text: 'Приняли' }, T1));
    expectOk(week.revise({ text: 'Приняли и сдали' }, T2));
    expect(wordsOf(week)).toEqual({
      ...{ text: 'Приняли и сдали', at: T2 },
      previous: [
        { text: 'Сдала макет', at: T0 },
        { text: 'Приняли', at: T1 },
      ],
    });
    expect(week.snapshot().at).toBe(T0);
    expect(week.pullEvents()).toEqual([]);
  });

  it('О123: строки о людях, минуты, те же слова — отказы, слова целы', () => {
    const week = weekBySchool();
    const people = [{ personId: VERA, text: 'Макет' }];
    expectErr(week.revise({ text: 'Да', people }, T1), 'REPORT_NOT_SUMMARY');
    expectErr(week.revise({ text: 'Да', minutes: 5 }, T1), 'REPORT_NO_MINUTES');
    const same = { text: 'Сдала макет' };
    expectErr(week.revise(same, T1), 'REPORT_NOTHING_CHANGED');
    expect(wordsOf(week)).toEqual({ ...same, at: T0 });
  });

  it('стёрта — след без слов; ещё раз — ничего; правка — REPORT_ERASED', () => {
    const week = weekBySchool();
    expectOk(week.revise({ text: 'Приняли' }, T1));
    expectOk(week.erase(T1));
    const row = week.snapshot();
    expect(row).toMatchObject({ to: '2027-01-10', app: SCHOOL.app });
    expect(row.erasedAt).toBe(T1);
    expect(row).not.toHaveProperty('words');
    expectOk(week.erase(T2));
    expect(week.snapshot()).toEqual(row);
    expectErr(week.revise({ text: 'Снова' }, T2), 'REPORT_ERASED');
  });

  it('своя — только приложению, что записало; человеку — никогда', () => {
    const week = weekBySchool();
    expect(week.isBy(SCHOOL)).toBe(true);
    expect(week.isBy({ app: 'u7-dev' })).toBe(false);
    expect(week.isBy(VERA)).toBe(false);
  });
});
