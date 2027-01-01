import { expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
import { CompanyWeekAr, CompanyWeekArDef } from './company-week.ar';
import type { WeekDays } from './week-days';

const [COMPANY, ANNA] = [testUuid('company'), testUuid('anna')];
const HOUR = 3_600_000;
const FIRST = Temporal.PlainDate.from('2026-12-07');
/** Дни, у которых сверяем неделю: с запасом до первой и после последней. */
const DAYS = Array.from({ length: 900 }, (_, days) =>
  FIRST.add({ days }).toString(),
);

const dayAfter = (day: string) =>
  Temporal.PlainDate.from(day).add({ days: 1 }).toString();

/** Тот же ряд чисел при том же зерне: упавший случай повторится. */
function randomOf(seed: number) {
  let state = seed;
  return (limit: number): number => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return Math.floor((state / 2 ** 32) * limit);
  };
}

/** Недели всех дней — и что каждый день ровно в одной. */
function weeksOf(week: CompanyWeekAr): WeekDays[] {
  const weeks: WeekDays[] = [];
  for (const day of DAYS) {
    const { from, to } = week.weekOf(day);
    const last = weeks.at(-1);
    if (last && day <= last.to) {
      expect({ day, from, to }).toEqual({ day, ...last });
      continue;
    }
    // Первый день недели — встык с прошлой; у самой ранней он бывает до ряда.
    if (last) expect(from).toBe(day);
    expect(from <= day && day <= to).toBe(true);
    weeks.push({ from, to });
  }
  return weeks;
}

it.each([1, 2, 3, 4, 5, 6, 7, 8])(
  'О118, зерно %i: сто смен и сборок — каждый день в одной неделе, собранные не сдвинулись',
  (seed) => {
    const random = randomOf(seed);
    let now = Date.UTC(2027, 0, 13, 7);
    let day = { hour: 5, timeZone: 'Asia/Oral' };
    const week = expectOk(CompanyWeekAr.create(COMPANY, now, day));
    let settled: WeekDays[] = [];
    let gathered = 0;
    for (let step = 0; step < 100; step++) {
      now += random(5 * 24) * HOUR;
      const act = random(6);
      if (act <= 1) {
        const time = { weekday: 1 + random(7), hour: random(24) };
        week.setTime(time, ANNA, now, day);
      } else if (act === 2) {
        week.setTime(undefined, ANNA, now, day);
      } else if (act === 3) {
        day = { hour: random(24), timeZone: 'Asia/Oral' };
      } else {
        expectOk(week.begin(now, day));
        if (week.isStarted && random(3) > 0) {
          const { from, to, gatherAt } = week.next(now, day);
          expect(gatherAt).toBeLessThanOrEqual(now);
          expectOk(week.finish(now));
          expect(week.upTo).toBe(to);
          expect(week.weekOf(to)).toEqual({ from, to });
          gathered++;
        }
      }
      expect(v.is(CompanyWeekArDef.state, week.snapshot())).toBe(true);
      const weeks = weeksOf(week);
      const started = week.isStarted ? week.next(now, day).to : week.upTo;
      expect(weeks).toEqual(expect.arrayContaining(settled));
      settled = weeks.filter(({ to }) => to <= started);
    }
    expect(gathered).toBeGreaterThan(5);
  },
);

it.each([1, 2, 3, 4, 5, 6, 7, 8])(
  'О118, зерно %i: задание ходит каждый час — недели собраны встык, обещанная не переложена',
  (seed) => {
    const random = randomOf(seed);
    let now = Date.UTC(2027, 0, 13, 7);
    let day = { hour: random(24), timeZone: 'Asia/Oral' };
    const week = expectOk(CompanyWeekAr.create(COMPANY, now, day));
    let last = week.upTo;
    let gathered = 0;
    for (let hour = 0; hour < 180 * 24; hour++) {
      // Называют между прогонами: час недели бывает уже прошёл.
      now += HOUR / 2;
      if (random(40) === 0) {
        const { named } = week;
        const due = week.next(now, day);
        const time = { weekday: 1 + random(7), hour: random(24) };
        const isSet = week.setTime(
          random(5) ? time : undefined,
          ANNA,
          now,
          day,
        );
        const isPromised = named && named.at < due.gatherAt;
        if (isSet.ok && isPromised && due.gatherAt <= now) {
          expect(week.next(now, day)).toEqual(due);
        }
      }
      if (random(100) === 0) {
        day = { hour: random(24), timeZone: 'Asia/Oral' };
      }
      now += HOUR / 2;
      expectOk(week.begin(now, day));
      // Итоги записались не все — та же неделя в следующий час.
      if (!week.isStarted || random(4) === 0) continue;
      const { from, to } = week.next(now, day);
      expect({ seed, from }).toEqual({ seed, from: dayAfter(last) });
      expectOk(week.finish(now));
      last = to;
      gathered++;
    }
    expect(gathered).toBeGreaterThan(20);
  },
);
