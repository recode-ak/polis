import { describe, expect, it } from 'bun:test';
import { gatherAt, lastDayOf, weekOf } from './week-days';

const at = (moment: string) => Date.parse(`${moment}+05:00`);
const oral = (hour: number) => ({ hour, timeZone: 'Asia/Oral' });
const [MONDAY, THURSDAY, SATURDAY, SUNDAY] = [1, 4, 6, 7] as const;

describe('lastDayOf', () => {
  it.each([
    [5, 9, SUNDAY],
    [5, 5, SUNDAY],
    [5, 4, SATURDAY],
    [18, 18, MONDAY],
    [18, 17, SUNDAY],
    [11, 11, SUNDAY],
    [12, 12, MONDAY],
  ])(
    'О113: день в %i:00, неделя в понедельник, %i:00 — кончается днём %i',
    (hour, weekHour, last) => {
      expect(lastDayOf({ weekday: 1, hour: weekHour }, hour)).toBe(last);
    },
  );

  it('воскресенье, 9:00 — неделя с воскресенья по субботу', () => {
    expect(lastDayOf({ weekday: 7, hour: 9 }, 5)).toBe(SATURDAY);
  });
});

describe('weekOf', () => {
  // 11 января 2027 — понедельник.
  it('О114: правил нет — с понедельника по воскресенье', () => {
    const week = { from: '2027-01-11', to: '2027-01-17' };
    for (const day of ['2027-01-11', '2027-01-13', '2027-01-17']) {
      expect(weekOf(day, [])).toEqual(week);
    }
    expect(weekOf('2027-01-18', []).from).toBe('2027-01-18');
  });

  it('О115: правило с понедельника, кончается четвергом — первая неделя в четыре дня', () => {
    const rules = [{ since: '2027-01-11', last: THURSDAY }];
    expect(weekOf('2027-01-10', rules)).toEqual({
      ...{ from: '2027-01-04', to: '2027-01-10' },
    });
    expect(weekOf('2027-01-12', rules)).toEqual({
      ...{ from: '2027-01-11', to: '2027-01-14' },
    });
    expect(weekOf('2027-01-15', rules)).toEqual({
      ...{ from: '2027-01-15', to: '2027-01-21' },
    });
  });

  it('новое правило началось посреди недели прежнего — она кончается днём раньше', () => {
    const rules = [{ since: '2027-01-13', last: SUNDAY }];
    expect(weekOf('2027-01-12', rules)).toEqual({
      ...{ from: '2027-01-11', to: '2027-01-12' },
    });
    expect(weekOf('2027-01-13', rules)).toEqual({
      ...{ from: '2027-01-13', to: '2027-01-17' },
    });
  });

  it('новое правило началось с последнего дня прежней недели — он уже в новой', () => {
    const rules = [{ since: '2027-01-17', last: SUNDAY }];
    expect(weekOf('2027-01-16', rules).to).toBe('2027-01-16');
    expect(weekOf('2027-01-17', rules).from).toBe('2027-01-17');
  });
});

describe('gatherAt', () => {
  const sunday = '2027-01-17';

  it('обычная неделя — понедельник, 9:00', () => {
    const time = { weekday: 1, hour: 9 };
    expect(gatherAt(sunday, time, oral(5))).toBe(at('2027-01-18T09:00'));
    expect(gatherAt(sunday, time, oral(18))).toBe(at('2027-01-18T09:00'));
  });

  it('О116: день закрывается позже часа недели — ждём день', () => {
    const time = { weekday: 1, hour: 9 };
    expect(gatherAt(sunday, time, oral(10))).toBe(at('2027-01-18T10:00'));
    const evening = { weekday: 1, hour: 18 };
    const monday = '2027-01-18';
    expect(gatherAt(monday, evening, oral(18))).toBe(at('2027-01-18T18:00'));
    expect(gatherAt(monday, evening, oral(19))).toBe(at('2027-01-18T19:00'));
    expect(gatherAt(monday, evening, oral(5))).toBe(at('2027-01-19T05:00'));
  });

  it('О116: сменили пояс дня — час недели по новому', () => {
    const day = { hour: 5, timeZone: 'Europe/Berlin' };
    const moment = gatherAt(sunday, { weekday: 1, hour: 9 }, day);
    expect(moment).toBe(Date.parse('2027-01-18T09:00+01:00'));
  });

  it('час раньше дня на сутки: суббота, понедельник, 4:00', () => {
    const moment = gatherAt('2027-01-16', { weekday: 1, hour: 4 }, oral(5));
    expect(moment).toBe(at('2027-01-18T04:00'));
  });
});
