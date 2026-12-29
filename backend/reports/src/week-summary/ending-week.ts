import type {
  AwaitedWeek,
  CompanyWeekAr,
  EndingWeek,
  SummaryTime,
} from '@polis/domain/reports';
import type { Timestamp } from 'dmg-core';
import { weekIdOf } from './week-id';

/** Недели компании и час её итога дня, как их отдаёт `knownWeek`. */
export type CompanyWeeks = {
  readonly week: CompanyWeekAr;
  readonly day: SummaryTime;
};

/** Неделя, которую кончает этот день, ГГГГ-ММ-ДД; не последний — её нет. */
export function endingWeek(
  { week, day: time }: CompanyWeeks,
  day: string,
  now: Timestamp,
): EndingWeek | undefined {
  return endingWeekOf(week.uuid, week.gatheringOf(day, now, time), day);
}

/** То же, когда неделя этого дня уже известна. */
export const endingWeekOf = (
  companyId: string,
  week: AwaitedWeek,
  day: string,
): EndingWeek | undefined =>
  week.to === day
    ? { weekId: weekIdOf({ polisId: companyId }, day), ...week }
    : undefined;
