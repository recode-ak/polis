import type { LanguageModel } from '@polis/be-app';
import { ReportsModuleDef } from '@polis/domain/reports';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import type { CompanyDayRepo } from './company-day/company-day.repo';
import { GetSummaryTimeUc } from './company-day/uc/get-summary-time.uc';
import { SetSummaryTimeUc } from './company-day/uc/set-summary-time.uc';
import type { CompanyWeekRepo } from './company-week/company-week.repo';
import { GetWeekTimeUc } from './company-week/uc/get-week-time.uc';
import { SetWeekTimeUc } from './company-week/uc/set-week-time.uc';
import type { DaySummaryRepo } from './day-summary/day-summary.repo';
import { CollectDaySummariesJob } from './day-summary/job/collect-day-summaries.job';
import { ListDaySummariesUc } from './day-summary/uc/list-day-summaries.uc';
import { ListSummaryEntriesUc } from './day-summary/uc/list-summary-entries.uc';
import type { ReportRepo } from './report/report.repo';
import { EraseReportUc } from './report/uc/erase-report.uc';
import { ListPersonReportsUc } from './report/uc/list-person-reports.uc';
import { ListReportsUc } from './report/uc/list-reports.uc';
import { RecordAppReportUc } from './report/uc/record-app-report.uc';
import { ReviseReportUc } from './report/uc/revise-report.uc';
import { WriteReportUc } from './report/uc/write-report.uc';
import type { ReportingMarkRepo } from './reporting-mark/reporting-mark.repo';
import { GetReportingMarkUc } from './reporting-mark/uc/get-reporting-mark.uc';
import { SetReportingMarkUc } from './reporting-mark/uc/set-reporting-mark.uc';
import { ListWeeksUc } from './week-report/uc/list-weeks.uc';
import { RecordAppWeekUc } from './week-report/uc/record-app-week.uc';
import type { WeekReportRepo } from './week-report/week-report.repo';
import type { WeekSummaryRepo } from './week-summary/week-summary.repo';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`) + репозитории. */
export type ReportsDeps = ModuleDeps & {
  readonly reportRepo: ReportRepo;
  readonly companyDayRepo: CompanyDayRepo;
  readonly daySummaryRepo: DaySummaryRepo;
  readonly reportingMarkRepo: ReportingMarkRepo;
  readonly companyWeekRepo: CompanyWeekRepo;
  readonly weekReportRepo: WeekReportRepo;
  readonly weekSummaryRepo: WeekSummaryRepo;
  /** Чем пересказывать день и неделю. */
  readonly model: LanguageModel;
  /** Пересказывать ли неделю; не сказано — как решено в домене. */
  readonly isWeekRetold?: boolean | undefined;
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
    listDaySummaries: ListDaySummariesUc,
    listSummaryEntries: ListSummaryEntriesUc,
    setReportingMark: SetReportingMarkUc,
    getReportingMark: GetReportingMarkUc,
    setWeekTime: SetWeekTimeUc,
    getWeekTime: GetWeekTimeUc,
    recordAppWeek: RecordAppWeekUc,
    listWeeks: ListWeeksUc,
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
