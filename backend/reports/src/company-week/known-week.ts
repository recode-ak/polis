import {
  CompanyWeekAr,
  DEFAULT_SUMMARY_TIME,
  type SummaryTime,
} from '@polis/domain/reports';
import { ok, type Timestamp } from 'dmg-core';
import type { ReportsDeps } from '../reports.module';

/**
 * Неделя компании и час её дня. Записи ещё нет — расписание обычное, а
 * прошедшие недели обработаны, как поставит первый прогон.
 */
export async function knownWeek(
  {
    companyDayRepo,
    companyWeekRepo,
  }: Pick<ReportsDeps, 'companyDayRepo' | 'companyWeekRepo'>,
  companyId: string,
  now: Timestamp,
) {
  const day: SummaryTime =
    (await companyDayRepo.findById(companyId))?.named ?? DEFAULT_SUMMARY_TIME;
  const known = await companyWeekRepo.findById(companyId);
  const week = known ? ok(known) : CompanyWeekAr.create(companyId, now, day);
  return week.ok ? ok({ week: week.value, day }) : week;
}
