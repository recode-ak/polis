import { ModuleDef } from 'dmg-core';
import { LaborModuleDef } from '../labor/contract';
import { ExternalPolisModuleDef, PolisModuleDef } from '../polis/contract';
import {
  ExternalProjectsModuleDef,
  ProjectsModuleDef,
} from '../projects/contract';
import { UserModuleDef } from '../user/contract';
import { CompanyDayArDef } from './company-day/company-day.ar';
import {
  ExternalGetSummaryTimeUcDef,
  GetSummaryTimeUcDef,
} from './company-day/uc/get-summary-time.uc';
import {
  ExternalSetSummaryTimeUcDef,
  SetSummaryTimeUcDef,
} from './company-day/uc/set-summary-time.uc';
import { CompanyWeekArDef } from './company-week/company-week.ar';
import {
  ExternalGetWeekTimeUcDef,
  GetWeekTimeUcDef,
} from './company-week/uc/get-week-time.uc';
import {
  ExternalSetWeekTimeUcDef,
  SetWeekTimeUcDef,
} from './company-week/uc/set-week-time.uc';
import { DaySummaryArDef } from './day-summary/day-summary.ar';
import { CollectDaySummariesJobDef } from './day-summary/job/collect-day-summaries.job';
import {
  ExternalListDaySummariesUcDef,
  ListDaySummariesUcDef,
} from './day-summary/uc/list-day-summaries.uc';
import {
  ExternalListSummaryEntriesUcDef,
  ListSummaryEntriesUcDef,
} from './day-summary/uc/list-summary-entries.uc';
import { ReportArDef } from './report/report.ar';
import {
  EraseReportUcDef,
  ExternalEraseReportUcDef,
} from './report/uc/erase-report.uc';
import {
  ExternalListPersonReportsUcDef,
  ListPersonReportsUcDef,
} from './report/uc/list-person-reports.uc';
import {
  ExternalListReportsUcDef,
  ListReportsUcDef,
} from './report/uc/list-reports.uc';
import {
  ExternalRecordAppReportUcDef,
  RecordAppReportUcDef,
} from './report/uc/record-app-report.uc';
import {
  ExternalReviseReportUcDef,
  ReviseReportUcDef,
} from './report/uc/revise-report.uc';
import {
  ExternalWriteReportUcDef,
  WriteReportUcDef,
} from './report/uc/write-report.uc';
import { ReportingMarkArDef } from './reporting-mark/reporting-mark.ar';
import {
  ExternalGetReportingMarkUcDef,
  GetReportingMarkUcDef,
} from './reporting-mark/uc/get-reporting-mark.uc';
import {
  ExternalSetReportingMarkUcDef,
  SetReportingMarkUcDef,
} from './reporting-mark/uc/set-reporting-mark.uc';
import {
  ExternalListWeeksUcDef,
  ListWeeksUcDef,
} from './week-report/uc/list-weeks.uc';
import {
  ExternalRecordAppWeekUcDef,
  RecordAppWeekUcDef,
} from './week-report/uc/record-app-week.uc';
import { WeekReportArDef } from './week-report/week-report.ar';
import { WeekSummaryArDef } from './week-summary/week-summary.ar';
// gen:defs:imports

export const ReportsModuleDef = ModuleDef.define({
  name: 'reports',
  label: 'Отчётность',
  description:
    'Что сделано за день, словами: отчёт к полису или к его цели. Пишет приложение, которое ведёт полис, — о ком угодно и общий — или человек о себе; отчёт за неделю кладёт только приложение; правит и стирает только записавший. Чтения — по месту и по человеку — показывают отчёты вместе со словами закрытых задач и записей работы; сами эти слова остаются в задаче и в «Труде», там же и часы: копий здесь нет. Раз в день собирает и итог: что сделано за день по цели, в полисе и в компании, структурой из хода дел, задач и записей; из помеченного дела берёт только присланное приложением. Отчёт и итог ничего не принимают и дела не двигают.',
  dependsOn: [
    PolisModuleDef,
    ProjectsModuleDef,
    LaborModuleDef,
    UserModuleDef,
    // gen:defs:dependsOn
  ],
  aggregates: [
    ReportArDef,
    CompanyDayArDef,
    DaySummaryArDef,
    ReportingMarkArDef,
    CompanyWeekArDef,
    WeekReportArDef,
    WeekSummaryArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    RecordAppReportUcDef,
    WriteReportUcDef,
    ReviseReportUcDef,
    EraseReportUcDef,
    ListReportsUcDef,
    ListPersonReportsUcDef,
    SetSummaryTimeUcDef,
    GetSummaryTimeUcDef,
    ListDaySummariesUcDef,
    ListSummaryEntriesUcDef,
    SetReportingMarkUcDef,
    GetReportingMarkUcDef,
    SetWeekTimeUcDef,
    GetWeekTimeUcDef,
    RecordAppWeekUcDef,
    ListWeeksUcDef,
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    CollectDaySummariesJobDef,
    // gen:defs:jobs
  ],
});

/** Договор модуля для других приложений: `dependsOn` — чьи отказы он называет. */
export const ExternalReportsModuleDef = ModuleDef.define({
  name: ReportsModuleDef.name,
  label: 'Отчётность (open-polis)',
  description:
    'Что сделано за день, словами: отчёты к полису или к его цели, поручения, закрытые выполненными, и работа с агентами. Отчёт пишет приложение, которое ведёт полис, или человек о себе; отчёт за неделю — только приложение; правит и стирает только записавший. Раз в день polis собирает итог: что сделано по цели, в полисе и в компании. Читают все: по полису, по цели или по человеку.',
  external: true,
  dependsOn: [ExternalPolisModuleDef, ExternalProjectsModuleDef],
  aggregates: [
    ReportArDef,
    CompanyDayArDef,
    DaySummaryArDef,
    ReportingMarkArDef,
    CompanyWeekArDef,
    WeekReportArDef,
    WeekSummaryArDef,
  ],
  useCases: [
    ExternalRecordAppReportUcDef,
    ExternalWriteReportUcDef,
    ExternalReviseReportUcDef,
    ExternalEraseReportUcDef,
    ExternalListReportsUcDef,
    ExternalListPersonReportsUcDef,
    ExternalSetSummaryTimeUcDef,
    ExternalGetSummaryTimeUcDef,
    ExternalListDaySummariesUcDef,
    ExternalListSummaryEntriesUcDef,
    ExternalSetReportingMarkUcDef,
    ExternalGetReportingMarkUcDef,
    ExternalSetWeekTimeUcDef,
    ExternalGetWeekTimeUcDef,
    ExternalRecordAppWeekUcDef,
    ExternalListWeeksUcDef,
  ],
  reactions: [],
  jobs: [],
});
