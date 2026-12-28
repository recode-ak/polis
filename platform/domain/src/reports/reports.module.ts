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
import { DaySummaryArDef } from './day-summary/day-summary.ar';
import { CollectDaySummariesJobDef } from './day-summary/job/collect-day-summaries.job';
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
// gen:defs:imports

export const ReportsModuleDef = ModuleDef.define({
  name: 'reports',
  label: 'Отчётность',
  description:
    'Что сделано за день, словами: отчёт к полису или к его цели. Пишет приложение, которое ведёт полис, — о ком угодно и общий — или человек о себе; правит и стирает только записавший. Чтения — по месту и по человеку — показывают отчёты вместе со словами закрытых задач и записей работы; сами эти слова остаются в задаче и в «Труде», там же и часы: копий здесь нет. Раз в день собирает и итог: что сделано за день по цели, в полисе и в компании, пересказом модели. Отчёт и итог ничего не принимают и дела не двигают.',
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
    'Что сделано за день, словами: отчёты к полису или к его цели, поручения, закрытые выполненными, и работа с агентами. Отчёт пишет приложение, которое ведёт полис, или человек о себе; правит и стирает только записавший. Читают все: по полису, по цели или по человеку.',
  external: true,
  dependsOn: [ExternalPolisModuleDef, ExternalProjectsModuleDef],
  aggregates: [ReportArDef, CompanyDayArDef],
  useCases: [
    ExternalRecordAppReportUcDef,
    ExternalWriteReportUcDef,
    ExternalReviseReportUcDef,
    ExternalEraseReportUcDef,
    ExternalListReportsUcDef,
    ExternalListPersonReportsUcDef,
    ExternalSetSummaryTimeUcDef,
    ExternalGetSummaryTimeUcDef,
  ],
  reactions: [],
  jobs: [],
});
