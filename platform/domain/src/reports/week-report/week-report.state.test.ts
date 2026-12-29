import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { T1 } from '../report/report.fixture';
import { weekBySchool } from './week-report.fixture';
import { WeekReportState } from './week-report.state';

const row = weekBySchool().snapshot();
const { words, ...bare } = row;
const { goalId: _, ...noGoal } = row;

describe('WeekReportState', () => {
  it.each<[string, object]>([
    ['о человеке в цели', row],
    ['стёртая', { ...bare, erasedAt: T1 }],
    ['в один день', { ...row, from: row.to }],
  ])('%s — читается', (_name, state) => {
    expect(v.is(WeekReportState, state)).toBe(true);
  });

  it.each<[string, object]>([
    ['человек без цели', noGoal],
    ['последний день раньше первого', { ...row, to: '2027-01-03' }],
    ['и слова, и след стёртых', { ...row, erasedAt: T1 }],
    ['ни слов, ни следа', bare],
    ['минуты в словах', { ...bare, words: { ...words, minutes: 5 } }],
    ['незнакомое поле', { ...row, mood: 'ok' }],
  ])('%s — отказ', (_name, state) => {
    expect(v.is(WeekReportState, state)).toBe(false);
  });
});
