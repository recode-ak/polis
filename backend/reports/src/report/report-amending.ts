import {
  type ReportAr,
  ReportErrors,
  WeekReportAr,
} from '@polis/domain/reports';
import { ok } from 'dmg-core';
import type { Trace, UnitOfWork } from 'dmg-core/app';
import type { WeekReportRepo } from '../week-report/week-report.repo';
import type { ReportRepo } from './report.repo';
import { appOf } from './report-writing';

/** Отчёт, который правят или стирают, и приложение, подписавшее запрос. */
export type Amending = {
  readonly report: ReportAr | WeekReportAr;
  readonly app: string | undefined;
};

/** Id у отчётов о дне и о неделе общий: ищут в обоих. */
type Repos = {
  readonly reportRepo: ReportRepo;
  readonly weekReportRepo: WeekReportRepo;
};

export async function amending(
  { reportRepo, weekReportRepo }: Repos,
  reportId: string,
  trace: Trace,
) {
  const report =
    (await reportRepo.findById(reportId)) ??
    (await weekReportRepo.findById(reportId));
  if (!report) return ReportErrors.NOT_FOUND.err({ reportId });
  return ok<Amending>({ report, app: appOf(trace) });
}

/** Записало ли это приложение; без подписи не узнать. */
export const isOwnReport = ({ report, app }: Amending): boolean =>
  app !== undefined && report.isBy({ app });

/** Исправленное — в своё хранилище. */
export const keep = (
  uow: UnitOfWork,
  { report }: Amending,
  { reportRepo, weekReportRepo }: Repos,
): void => {
  if (report instanceof WeekReportAr) uow.register(report, weekReportRepo);
  else uow.register(report, reportRepo);
};
