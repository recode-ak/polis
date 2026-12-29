/** Вход `open-polis/reports`: договор модуля «Отчётность» — то, что зовут из операций. */
export { PolisErrors } from '@polis/domain/polis/contract';
export { ProjectErrors } from '@polis/domain/projects/contract';
export {
  CompanyDayErrors,
  CompanyDayNoticeEvents,
  DaySummaryErrors,
  ExternalEraseReportUcDef as EraseReportUcDef,
  ExternalGetReportingMarkUcDef as GetReportingMarkUcDef,
  ExternalGetSummaryTimeUcDef as GetSummaryTimeUcDef,
  ExternalListDaySummariesUcDef as ListDaySummariesUcDef,
  ExternalListPersonReportsUcDef as ListPersonReportsUcDef,
  ExternalListReportsUcDef as ListReportsUcDef,
  ExternalListSummaryEntriesUcDef as ListSummaryEntriesUcDef,
  ExternalRecordAppReportUcDef as RecordAppReportUcDef,
  ExternalReportsModuleDef as ReportsModuleDef,
  ExternalReviseReportUcDef as ReviseReportUcDef,
  ExternalSetReportingMarkUcDef as SetReportingMarkUcDef,
  ExternalSetSummaryTimeUcDef as SetSummaryTimeUcDef,
  ExternalWriteReportUcDef as WriteReportUcDef,
  ReportErrors,
} from '@polis/domain/reports/contract';
