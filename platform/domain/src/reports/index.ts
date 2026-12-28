// API домена модуля reports для своего пакета реализации (включая контракт).

export * from './contract';
export { PolisPeople } from './report/polis-people';
export { type CreateReport, ReportAr, ReportArDef } from './report/report.ar';
export type { ReportPlace } from './report/report.rules';
// gen:exports
