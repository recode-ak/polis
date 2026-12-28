import { type ReportAr, ReportErrors } from '@polis/domain/reports';
import { ok } from 'dmg-core';
import type { Trace } from 'dmg-core/app';
import type { ReportRepo } from './report.repo';
import { appOf } from './report-writing';

/** Отчёт, который правят или стирают, и приложение, подписавшее запрос. */
export type Amending = {
  readonly report: ReportAr;
  readonly app: string | undefined;
};

export async function amending(
  repo: ReportRepo,
  reportId: string,
  trace: Trace,
) {
  const report = await repo.findById(reportId);
  if (!report) return ReportErrors.NOT_FOUND.err({ reportId });
  return ok<Amending>({ report, app: appOf(trace) });
}

/** Записало ли это приложение; без подписи не узнать. */
export const isOwnReport = ({ report, app }: Amending): boolean =>
  app !== undefined && report.isBy({ app });
