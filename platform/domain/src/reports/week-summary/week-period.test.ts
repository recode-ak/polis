import { expect, it } from 'bun:test';
import { weekPeriod } from './week-period';

const at = (moment: string) => Date.parse(`${moment}+05:00`);
const week = { from: '2027-01-11', to: '2027-01-17' };
const time = { hour: 10, timeZone: 'Asia/Oral' };

it('итогов крайних дней нет — по нынешнему часу', () => {
  const middle = { day: '2027-01-13', from: 1, to: 2 };
  expect(weekPeriod(week, [middle], time)).toEqual({
    ...{ from: at('2027-01-11T10:00'), to: at('2027-01-18T10:00') },
    timeZone: 'Asia/Oral',
  });
});

it('час дня сменили — от начала первого итога до конца последнего, их бывает два', () => {
  const [start, noon, end] = [
    ...['2027-01-11T05:00', '2027-01-11T19:00', '2027-01-18T05:00'].map(at),
  ] as [number, number, number];
  const days = [
    { day: week.from, from: noon, to: noon + 1 },
    { day: week.from, from: start, to: noon },
    { day: week.to, from: end - 2, to: end },
    { day: week.to, from: end - 3, to: end - 2 },
  ];
  expect(weekPeriod(week, days, time)).toMatchObject({ from: start, to: end });
});
