/** Вход `open-polis/reports`: договор модуля «Отчётность» — то, что зовут из операций. */
export { PolisErrors } from '@polis/domain/polis/contract';
export { ProjectErrors } from '@polis/domain/projects/contract';
export {
  ExternalEraseReportUcDef as EraseReportUcDef,
  ExternalListPersonReportsUcDef as ListPersonReportsUcDef,
  ExternalListReportsUcDef as ListReportsUcDef,
  ExternalRecordAppReportUcDef as RecordAppReportUcDef,
  ExternalReportsModuleDef as ReportsModuleDef,
  ExternalReviseReportUcDef as ReviseReportUcDef,
  ExternalWriteReportUcDef as WriteReportUcDef,
  ReportErrors,
} from '@polis/domain/reports/contract';
