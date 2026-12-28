/** Вход `open-polis/reports`: договор модуля «Отчётность» — то, что зовут из операций. */
export { PolisErrors } from '@polis/domain/polis/contract';
export { ProjectErrors } from '@polis/domain/projects/contract';
export {
  CompanyDayErrors,
  ExternalEraseReportUcDef as EraseReportUcDef,
  ExternalGetReportingMarkUcDef as GetReportingMarkUcDef,
  ExternalGetSummaryTimeUcDef as GetSummaryTimeUcDef,
  ExternalListPersonReportsUcDef as ListPersonReportsUcDef,
  ExternalListReportsUcDef as ListReportsUcDef,
  ExternalRecordAppReportUcDef as RecordAppReportUcDef,
  ExternalReportsModuleDef as ReportsModuleDef,
  ExternalReviseReportUcDef as ReviseReportUcDef,
  ExternalSetReportingMarkUcDef as SetReportingMarkUcDef,
  ExternalSetSummaryTimeUcDef as SetSummaryTimeUcDef,
  ExternalWriteReportUcDef as WriteReportUcDef,
  ReportErrors,
} from '@polis/domain/reports/contract';
