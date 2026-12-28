import type { LanguageModel } from '@polis/be-app';
import { ReportsModuleDef } from '@polis/domain/reports';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import type { CompanyDayRepo } from './company-day/company-day.repo';
import { GetSummaryTimeUc } from './company-day/uc/get-summary-time.uc';
import { SetSummaryTimeUc } from './company-day/uc/set-summary-time.uc';
import type { DaySummaryRepo } from './day-summary/day-summary.repo';
import { CollectDaySummariesJob } from './day-summary/job/collect-day-summaries.job';
import type { ReportRepo } from './report/report.repo';
import { EraseReportUc } from './report/uc/erase-report.uc';
import { ListPersonReportsUc } from './report/uc/list-person-reports.uc';
import { ListReportsUc } from './report/uc/list-reports.uc';
import { RecordAppReportUc } from './report/uc/record-app-report.uc';
import { ReviseReportUc } from './report/uc/revise-report.uc';
import { WriteReportUc } from './report/uc/write-report.uc';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`) + репозитории. */
export type ReportsDeps = ModuleDeps & {
  readonly reportRepo: ReportRepo;
  readonly companyDayRepo: CompanyDayRepo;
  readonly daySummaryRepo: DaySummaryRepo;
  /** Чем пересказывать день. */
  readonly model: LanguageModel;
  // gen:deps
};

/** Карта «Def → класс» модуля reports (API-05). */
export const reportsMap = {
  useCases: {
    recordAppReport: RecordAppReportUc,
    writeReport: WriteReportUc,
    reviseReport: ReviseReportUc,
    eraseReport: EraseReportUc,
    listReports: ListReportsUc,
    listPersonReports: ListPersonReportsUc,
    setSummaryTime: SetSummaryTimeUc,
    getSummaryTime: GetSummaryTimeUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
    collectDaySummaries: CollectDaySummariesJob,
    // gen:defs:jobs
  },
} satisfies ModuleMap<typeof ReportsModuleDef, ReportsDeps, Identified>;

export function createReportsModule(deps: ReportsDeps) {
  return new ModuleFromDef<typeof ReportsModuleDef, ReportsDeps, Identified>(
    ReportsModuleDef,
    reportsMap,
    deps,
  );
}
