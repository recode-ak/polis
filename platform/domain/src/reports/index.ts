// API домена модуля reports для своего пакета реализации (включая контракт).

export { CompanyDayAr, CompanyDayArDef } from './company-day/company-day.ar';
export {
  DEFAULT_SUMMARY_TIME,
  dayOfSummary,
  lastBoundary,
  momentOfReport,
  nextBoundary,
  type SummaryTime,
} from './company-day/summary-time';
export * from './contract';
export { PolisPeople } from './report/polis-people';
export { type CreateReport, ReportAr, ReportArDef } from './report/report.ar';
export type { ReportPlace } from './report/report.rules';
export type { ReportEntry } from './report/report-entry';
// gen:exports
