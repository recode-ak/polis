import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { daysIn, TimeZoneField } from './zone-day';

describe('день мига в поясе', () => {
  // 11 января, 18:59 и 19:00 UTC: в Уральске, +5, — 23:59 и полночь.
  const [before, midnight] = [
    Date.UTC(2027, 0, 11, 18, 59),
    Date.UTC(2027, 0, 11, 19),
  ] as const;

  it.each([
    ['Asia/Oral', before, '2027-01-11'],
    ['Asia/Oral', midnight, '2027-01-12'],
    ['UTC', midnight, '2027-01-11'],
    // Крайние пояса: +14 и −11.
    ['Pacific/Kiritimati', Date.UTC(2027, 0, 11, 9, 59), '2027-01-11'],
    ['Pacific/Kiritimati', Date.UTC(2027, 0, 11, 10), '2027-01-12'],
    ['Pacific/Pago_Pago', Date.UTC(2027, 0, 11, 10, 59), '2027-01-10'],
    ['Pacific/Pago_Pago', Date.UTC(2027, 0, 11, 11), '2027-01-11'],
    // Берлин: зимой +1, летом +2 — полночь в разные часы UTC.
    ['Europe/Berlin', Date.UTC(2027, 0, 11, 22, 30), '2027-01-11'],
    ['Europe/Berlin', Date.UTC(2027, 6, 11, 22, 30), '2027-07-12'],
  ])('%s, %d — %s', (zone, at, day) => {
    expect(daysIn(zone)(at)).toBe(day);
  });
});

describe('пояс на входе', () => {
  it.each(['Asia/Oral', 'Europe/Berlin', 'UTC'])('%s — можно', (zone) => {
    expect(v.parse(TimeZoneField, zone)).toBe(zone);
  });

  it.each(['Asia/Uralsk', 'местный', '', 5])('%p — отказ', (zone) => {
    expect(v.is(TimeZoneField, zone)).toBe(false);
  });
});
