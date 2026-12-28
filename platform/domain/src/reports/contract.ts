/**
 * Контракт модуля reports (D-45) — вход для остального кода: паспорт модуля,
 * Def внешних операций и ошибки. Ar, ArDef и схемы entity сюда не входят.
 */

/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { ReportErrors } from './report/report.errors';
/** Кто: транспорт. Зачем: стереть свой отчёт. */
export { EraseReportUcDef } from './report/uc/erase-report.uc';
/** Кто: транспорт. Зачем: записать отчёт от имени приложения. */
export { RecordAppReportUcDef } from './report/uc/record-app-report.uc';
/** Кто: транспорт. Зачем: исправить свой отчёт. */
export { ReviseReportUcDef } from './report/uc/revise-report.uc';
/** Кто: транспорт. Зачем: записать, что человек сделал сам. */
export { WriteReportUcDef } from './report/uc/write-report.uc';
/** Кто: сборка приложения. Зачем: паспорт модуля. */
export { ReportsModuleDef } from './reports.module';
