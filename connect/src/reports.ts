/** Вход `open-polis/reports`: договор модуля «Отчётность» — то, что зовут из операций. */
export { PolisErrors } from '@polis/domain/polis/contract';
export { ProjectErrors } from '@polis/domain/projects/contract';
export {
  CompanyDayErrors,
  CompanyDayNoticeEvents,
  CompanyWeekErrors,
  DaySummaryErrors,
  ExternalEraseReportUcDef as EraseReportUcDef,
  ExternalGetReportingMarkUcDef as GetReportingMarkUcDef,
  ExternalGetSummaryTimeUcDef as GetSummaryTimeUcDef,
  ExternalGetWeekTimeUcDef as GetWeekTimeUcDef,
  ExternalListDaySummariesUcDef as ListDaySummariesUcDef,
  ExternalListPersonReportsUcDef as ListPersonReportsUcDef,
  ExternalListReportsUcDef as ListReportsUcDef,
  ExternalListSummaryEntriesUcDef as ListSummaryEntriesUcDef,
  ExternalListWeeksUcDef as ListWeeksUcDef,
  ExternalRecordAppReportUcDef as RecordAppReportUcDef,
  ExternalRecordAppWeekUcDef as RecordAppWeekUcDef,
  ExternalReportsModuleDef as ReportsModuleDef,
  ExternalReviseReportUcDef as ReviseReportUcDef,
  ExternalSetReportingMarkUcDef as SetReportingMarkUcDef,
  ExternalSetSummaryTimeUcDef as SetSummaryTimeUcDef,
  ExternalSetWeekTimeUcDef as SetWeekTimeUcDef,
  ExternalWriteReportUcDef as WriteReportUcDef,
  ReportErrors,
} from '@polis/domain/reports/contract';
