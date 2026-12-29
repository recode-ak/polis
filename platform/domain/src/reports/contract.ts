/**
 * Контракт модуля reports (D-45) — вход для остального кода: паспорт модуля,
 * Def внешних операций и ошибки. Ar, ArDef и схемы entity сюда не входят.
 */

/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { CompanyDayErrors } from './company-day/company-day.errors';
/** Кто: сборка и пакет `open-polis`. Зачем: весть, что итог дня готов. */
export { CompanyDayNoticeEvents } from './company-day/company-day-notice.events';
/** Кто: транспорт; `External…` — другие приложения. Зачем: показать час итога и когда ждать следующий. */
export {
  ExternalGetSummaryTimeUcDef,
  GetSummaryTimeUcDef,
} from './company-day/uc/get-summary-time.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: назвать час итога компании. */
export {
  ExternalSetSummaryTimeUcDef,
  SetSummaryTimeUcDef,
} from './company-day/uc/set-summary-time.uc';
/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { CompanyWeekErrors } from './company-week/company-week.errors';
/** Кто: транспорт; `External…` — другие приложения. Зачем: показать, когда складывают отчёт за неделю и какие дни в неё войдут. */
export {
  ExternalGetWeekTimeUcDef,
  GetWeekTimeUcDef,
} from './company-week/uc/get-week-time.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: назвать день и час отчёта за неделю. */
export {
  ExternalSetWeekTimeUcDef,
  SetWeekTimeUcDef,
} from './company-week/uc/set-week-time.uc';
/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { DaySummaryErrors } from './day-summary/day-summary.errors';
/** Кто: сборка приложения. Зачем: собрать итоги дня по команде. */
export { CollectDaySummariesJobDef } from './day-summary/job/collect-day-summaries.job';
/** Кто: транспорт; `External…` — другие приложения. Зачем: показать итоги дней. */
export {
  ExternalListDaySummariesUcDef,
  ListDaySummariesUcDef,
} from './day-summary/uc/list-day-summaries.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: от итога — к записям, что в него вошли и не вошли. */
export {
  ExternalListSummaryEntriesUcDef,
  ListSummaryEntriesUcDef,
} from './day-summary/uc/list-summary-entries.uc';
/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { ReportErrors } from './report/report.errors';
/** Кто: транспорт; `External…` — другие приложения. Зачем: стереть свой отчёт. */
export {
  EraseReportUcDef,
  ExternalEraseReportUcDef,
} from './report/uc/erase-report.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: показать, что сделал человек. */
export {
  ExternalListPersonReportsUcDef,
  ListPersonReportsUcDef,
} from './report/uc/list-person-reports.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: показать, что сделано за дни. */
export {
  ExternalListReportsUcDef,
  ListReportsUcDef,
} from './report/uc/list-reports.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: записать отчёт от имени приложения. */
export {
  ExternalRecordAppReportUcDef,
  RecordAppReportUcDef,
} from './report/uc/record-app-report.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: исправить свой отчёт. */
export {
  ExternalReviseReportUcDef,
  ReviseReportUcDef,
} from './report/uc/revise-report.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: записать, что человек сделал сам. */
export {
  ExternalWriteReportUcDef,
  WriteReportUcDef,
} from './report/uc/write-report.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: узнать, помечено ли дело для отчётности. */
export {
  ExternalGetReportingMarkUcDef,
  GetReportingMarkUcDef,
} from './reporting-mark/uc/get-reporting-mark.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: пометить дело, внутрь которого за итогом не ходят. */
export {
  ExternalSetReportingMarkUcDef,
  SetReportingMarkUcDef,
} from './reporting-mark/uc/set-reporting-mark.uc';
/** Кто: сборка приложения; `External…` — пакет `open-polis`. Зачем: паспорт модуля. */
export { ExternalReportsModuleDef, ReportsModuleDef } from './reports.module';
/** Кто: транспорт; `External…` — другие приложения. Зачем: показать недели дела и дойти от них до записей. */
export {
  ExternalListWeeksUcDef,
  ListWeeksUcDef,
} from './week-report/uc/list-weeks.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: положить готовый отчёт за неделю. */
export {
  ExternalRecordAppWeekUcDef,
  RecordAppWeekUcDef,
} from './week-report/uc/record-app-week.uc';
