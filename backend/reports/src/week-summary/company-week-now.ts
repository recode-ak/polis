import {
  CompanyWeekAr,
  DEFAULT_SUMMARY_TIME,
  type EndingWeek,
  type SummaryTime,
} from '@polis/domain/reports';
import type { Timestamp } from 'dmg-core';
import type { ReportsDeps } from '../reports.module';
import { weekIdOf } from './week-id';

type Repos = Pick<ReportsDeps, 'companyDayRepo' | 'companyWeekRepo'>;

/** Недели компании и час её итога дня: по нему они кончаются. */
export type CompanyWeekNow = {
  readonly week: CompanyWeekAr;
  readonly time: SummaryTime;
  /** Записи ещё нет: ни прогона не было, ни расписания не называли. */
  readonly isNew: boolean;
};

export async function companyWeekNow(
  { companyDayRepo, companyWeekRepo }: Repos,
  companyId: string,
  now: Timestamp,
): Promise<CompanyWeekNow> {
  const day = await companyDayRepo.findById(companyId);
  const time = day?.named ?? DEFAULT_SUMMARY_TIME;
  const known = await companyWeekRepo.findById(companyId);
  if (known) return { week: known, time, isNew: false };
  const res = CompanyWeekAr.create(companyId, now, time);
  if (!res.ok) throw new Error('Недели компании не завести');
  return { week: res.value, time, isNew: true };
}

/** Неделя, которую кончает этот день, ГГГГ-ММ-ДД; не последний — её нет. */
export function endingWeek(
  { week, time }: CompanyWeekNow,
  day: string,
  now: Timestamp,
): EndingWeek | undefined {
  const about = week.gatheringOf(day, now, time);
  if (about.to !== day) return undefined;
  return { weekId: weekIdOf({ polisId: week.uuid }, day), ...about };
}
