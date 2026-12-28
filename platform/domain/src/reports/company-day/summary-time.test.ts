import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_SUMMARY_TIME,
  dayOfSummary,
  lastBoundary,
  momentOfReport,
  nextBoundary,
} from './summary-time';

const HOUR = 60 * 60_000;
const at = (moment: string) => Date.parse(moment);
const morning = DEFAULT_SUMMARY_TIME;
const evening = { hour: 19, timeZone: 'Asia/Oral' };
const berlin = (hour: number) => ({ hour, timeZone: 'Europe/Berlin' });

describe('границы итога', () => {
  it('О36: час не назван — 5:00 в Asia/Oral', () => {
    expect(morning).toEqual({ hour: 5, timeZone: 'Asia/Oral' });
    const next = nextBoundary(at('2027-01-10T23:00Z'), morning);
    expect(next).toBe(at('2027-01-11T05:00+05:00'));
  });

  it('следующая — строго позже, прошлая — не позже: промежутки встык', () => {
    const border = at('2027-01-11T05:00+05:00');
    expect(nextBoundary(border - 1, morning)).toBe(border);
    expect(nextBoundary(border, morning)).toBe(border + 24 * HOUR);
    expect(lastBoundary(border, morning)).toBe(border);
    expect(lastBoundary(border - 1, morning)).toBe(border - 24 * HOUR);
  });

  it('О37: был 5:00, назвали 19:00 — следующий промежуток от прежней границы, 14 часов', () => {
    const from = lastBoundary(at('2027-01-11T09:00+05:00'), morning);
    const to = nextBoundary(from, evening);
    expect(to).toBe(at('2027-01-11T19:00+05:00'));
    expect(to - from).toBe(14 * HOUR);
    expect(nextBoundary(to, evening) - to).toBe(24 * HOUR);
  });

  it.each([
    ['весна', '2027-03-27T05:00+01:00', 23],
    ['осень', '2027-10-30T05:00+02:00', 25],
  ])('О39, %s: в сутках другое число часов', (_, from, hours) => {
    const to = nextBoundary(at(from), berlin(5));
    expect(to - at(from)).toBe(hours * HOUR);
    expect(nextBoundary(to, berlin(5)) - to).toBe(24 * HOUR);
  });

  it('О39: часа нет — первый миг после него, и граница в этот день одна', () => {
    const skipped = nextBoundary(at('2027-03-27T02:00+01:00'), berlin(2));
    expect(skipped).toBe(at('2027-03-28T03:00+02:00'));
    expect(lastBoundary(skipped, berlin(2))).toBe(skipped);
    const next = nextBoundary(skipped, berlin(2));
    expect(next).toBe(at('2027-03-29T02:00+02:00'));
  });

  it('О39: час дважды — первый, и граница в этот день одна', () => {
    const twice = nextBoundary(at('2027-10-30T02:00+02:00'), berlin(2));
    expect(twice).toBe(at('2027-10-31T02:00+02:00'));
    const next = nextBoundary(twice, berlin(2));
    expect(next).toBe(at('2027-11-01T02:00+01:00'));
    expect(lastBoundary(at('2027-10-31T02:30+01:00'), berlin(2))).toBe(twice);
  });
});

describe('dayOfSummary', () => {
  it.each([
    [0, '2027-01-10'],
    [5, '2027-01-10'],
    [11, '2027-01-10'],
    [12, '2027-01-11'],
    [19, '2027-01-11'],
    [23, '2027-01-11'],
  ])('час %i, граница 11 января — итог за %s', (hour, day) => {
    const time = { hour, timeZone: 'Asia/Oral' };
    const to = nextBoundary(at('2027-01-11T00:00+05:00') - 1, time);
    expect(dayOfSummary(to, time)).toBe(day);
  });
});

describe('часы переводят у полуночи', () => {
  // В Гренландии 23:00 субботы весной нет, а осенью он дважды; в Гаване весной
  // нет полуночи.
  const zones = ['America/Nuuk', 'America/Scoresbysund', 'America/Havana'];
  it.each(zones)('%s: в любой час итог у каждого дня один', (timeZone) => {
    const first = Temporal.PlainDate.from('2027-01-02');
    const year = Array.from({ length: 360 }, (_, days) =>
      first.add({ days }).toString(),
    );
    for (let hour = 0; hour < 24; hour++) {
      const time = { hour, timeZone };
      let to = nextBoundary(at('2027-01-01T00:00Z'), time);
      while (dayOfSummary(to, time) < '2027-01-02') to = nextBoundary(to, time);
      const days = year.map(() => {
        const day = dayOfSummary(to, time);
        expect(lastBoundary(to, time)).toBe(to);
        to = nextBoundary(to, time);
        return day;
      });
      expect([hour, days]).toEqual([hour, year]);
    }
  });

  it('Nuuk, 27 марта 2027: сутки кончаются в 23 часа по счёту, отчёт — в своём дне', () => {
    const [start, end] = ['2027-03-27T00:00-02:00', '2027-03-28T00:00-01:00'];
    const of = (moment: string) =>
      momentOfReport('2027-03-27', at(moment), 'America/Nuuk');
    expect(of('2027-03-20T00:00Z')).toBe(at(start));
    expect(of('2027-04-01T00:00Z')).toBe(at(end) - 1);
    expect(at(end) - at(start)).toBe(23 * HOUR);
  });
});

describe('momentOfReport', () => {
  const day = '2026-12-29';
  const last = at('2026-12-30T00:00+05:00') - 1;
  const of = (moment: string) => momentOfReport(day, at(moment), 'Asia/Oral');

  it('О58: за 29-е записан 30-го в 00:05 — последний миг 29-го, итог 5:00 30-го', () => {
    // По UTC ещё 29-е: день — в поясе компании, а не сервера.
    const moment = of('2026-12-30T00:05+05:00');
    expect(moment).toBe(last);
    const to = nextBoundary(moment, morning);
    expect(to).toBe(at('2026-12-30T05:00+05:00'));
    expect(dayOfSummary(to, morning)).toBe(day);
  });

  it('записан в свой день — миг записи; за завтра — первый миг названного дня', () => {
    expect(of('2026-12-29T14:00+05:00')).toBe(at('2026-12-29T14:00+05:00'));
    expect(of('2026-12-28T20:00+05:00')).toBe(at('2026-12-29T00:00+05:00'));
  });

  it('день перевода часов кончается своей полуночью', () => {
    const moment = momentOfReport(
      ...(['2027-10-31', at('2027-11-05T00:00Z'), 'Europe/Berlin'] as const),
    );
    expect(moment).toBe(at('2027-11-01T00:00+01:00') - 1);
  });
});
