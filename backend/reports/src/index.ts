// Вход пакета реализации reports для корня сборки (ARC-07, D-52): фабрика
// модуля и хранилище. UC снаружи не видны.
export { ReportSqliteRepo } from './infra/report.sqlite-repo';
export type { ReportRepo } from './report/report.repo';
export { createReportsModule, type ReportsDeps } from './reports.module';
// gen:exports
