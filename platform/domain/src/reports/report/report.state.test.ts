import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { bySchool, OLEG, summary, T1, VERA } from './report.fixture';
import { ReportState } from './report.state';

const { app: _, words, ...bare } = bySchool().snapshot();
const app = 'open-school';
const people = summary.people;
const { personId: __, ...common } = bare;

describe('ReportState', () => {
  it.each<[string, object]>([
    ['приложения', { ...bare, app, words }],
    ['человека', { ...bare, by: VERA, words }],
    ['общий, со строками', { ...common, app, words: { ...words, people } }],
    ['стёртый', { ...bare, app, erasedAt: T1 }],
  ])('отчёт %s — читается', (_name, row) => {
    expect(v.is(ReportState, row)).toBe(true);
  });

  const previous = [{ text: 'Было', people, at: T1 }];
  it.each<[string, object]>([
    ['не сказано, кто записал', { ...bare, words }],
    ['записали и человек, и приложение', { ...bare, app, by: OLEG, words }],
    [
      'строки в отчёте о человеке',
      { ...bare, app, words: { ...words, people } },
    ],
    [
      'они же в прежней редакции',
      { ...bare, app, words: { ...words, previous } },
    ],
    ['и слова, и след стёртых', { ...bare, app, words, erasedAt: T1 }],
    ['ни слов, ни следа', { ...bare, app }],
    ['незнакомое поле', { ...bare, app, words, mood: 'ok' }],
    [
      'незнакомое поле в словах',
      { ...bare, app, words: { ...words, mood: 1 } },
    ],
  ])('%s — отказ', (_name, row) => {
    expect(v.is(ReportState, row)).toBe(false);
  });
});
