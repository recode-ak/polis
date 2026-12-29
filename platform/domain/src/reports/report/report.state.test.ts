import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { bySchool, OLEG, summary, T1, VERA } from './report.fixture';
import { ReportState } from './report.state';

const { app: _, words, ...bare } = bySchool().snapshot();
const app = 'open-school';
const people = summary.people;
const { personId: __, ...common } = bare;
const timed = { ...words, minutes: 90 };
const timedBefore = {
  ...words,
  previous: [{ text: 'Было', minutes: 90, at: T1 }],
};

describe('ReportState', () => {
  it.each<[string, object]>([
    ['приложения', { ...bare, app, words }],
    ['человека', { ...bare, by: VERA, words }],
    ['общий, со строками', { ...common, app, words: { ...words, people } }],
    ['общий, с минутами', { ...common, app, words: timed }],
    ['общий, с минутами прежде', { ...common, app, words: timedBefore }],
    ['о человеке, с минутами', { ...bare, app, words: timed }],
    ['о человеке, с минутами прежде', { ...bare, app, words: timedBefore }],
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
    ['минуты от человека', { ...common, by: VERA, words: timed }],
    ['минуты от человека о себе', { ...bare, by: VERA, words: timed }],
    ['они же прежде', { ...bare, by: VERA, words: timedBefore }],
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
