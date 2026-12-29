import type { Timestamp } from 'dmg-core';
import {
  daysAfter,
  endOfSummary,
  type SummaryTime,
  type SummaryWindow,
} from '../company-day/summary-time';
import type { WeekDays } from '../company-week/week-days';

type CollectedDay = {
  readonly day: string;
  readonly from: Timestamp;
  readonly to: Timestamp;
};

/**
 * Миги начала и конца недели — по итогам её крайних дней: час дня могли сменить
 * посреди неё. Итога за крайний день нет — по нынешнему часу.
 */
export function weekPeriod(
  week: WeekDays,
  days: readonly CollectedDay[],
  time: SummaryTime,
): Pick<SummaryWindow, 'from' | 'to' | 'timeZone'> {
  const first = days.filter(({ day }) => day === week.from);
  const last = days.filter(({ day }) => day === week.to);
  return {
    from:
      first.length > 0
        ? Math.min(...first.map(({ from }) => from))
        : endOfSummary(daysAfter(week.from, -1), time),
    to:
      last.length > 0
        ? Math.max(...last.map(({ to }) => to))
        : endOfSummary(week.to, time),
    timeZone: time.timeZone,
  };
}
