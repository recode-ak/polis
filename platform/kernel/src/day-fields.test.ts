import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { DayFields } from './day-fields';

const day = DayFields.day('Срок');

const messages = (input: unknown) =>
  v.safeParse(day, input).issues?.map((issue) => issue.message);

const NO_DAY = 'Нужен день в виде ГГГГ-ММ-ДД';

describe('DayFields.day', () => {
  it('день календаря — как написан; прошедший и 29 февраля високосного — тоже', () => {
    for (const text of ['2027-06-01', '1999-12-31', '2028-02-29']) {
      expect(v.parse(day, text)).toBe(text);
    }
  });

  it.each([
    '2027-02-30',
    '2027-02-29',
    '2027-04-31',
    '2027-13-01',
    '2027-00-10',
    '2027-01-00',
  ])('%s — такого дня нет: отказ', (text) => {
    expect(messages(text)).toEqual([NO_DAY]);
  });

  it.each([
    '',
    '2027-6-1',
    '01.06.2027',
    '2027-06',
    '2027-06-01T00:00:00Z',
    ' 2027-06-01',
    '2027-06-01\n',
    '+002027-06-01',
  ])('%j — не тот вид: отказ', (text) => {
    expect(messages(text)).toEqual([NO_DAY]);
  });

  it('не текст — тот же отказ', () => {
    for (const input of [Date.UTC(2027, 5, 1), null, {}]) {
      expect(messages(input)).toEqual([NO_DAY]);
    }
  });
});
