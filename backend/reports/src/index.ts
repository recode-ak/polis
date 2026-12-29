// Вход пакета реализации reports для корня сборки (ARC-07, D-52): фабрика
// модуля и хранилища. UC снаружи не видны.
export type { CompanyDayRepo } from './company-day/company-day.repo';
export type { CompanyWeekRepo } from './company-week/company-week.repo';
export type { DaySummaryRepo } from './day-summary/day-summary.repo';
export { CompanyDaySqliteRepo } from './infra/company-day.sqlite-repo';
export { CompanyWeekSqliteRepo } from './infra/company-week.sqlite-repo';
export { DaySummarySqliteRepo } from './infra/day-summary.sqlite-repo';
export { ReportSqliteRepo } from './infra/report.sqlite-repo';
export { ReportingMarkSqliteRepo } from './infra/reporting-mark.sqlite-repo';
export { WeekReportSqliteRepo } from './infra/week-report.sqlite-repo';
export { WeekSummarySqliteRepo } from './infra/week-summary.sqlite-repo';
export type { ReportRepo } from './report/report.repo';
export type { ReportingMarkRepo } from './reporting-mark/reporting-mark.repo';
export { createReportsModule, type ReportsDeps } from './reports.module';
export type { WeekReportRepo } from './week-report/week-report.repo';
export type { WeekSummaryRepo } from './week-summary/week-summary.repo';
// gen:exports
