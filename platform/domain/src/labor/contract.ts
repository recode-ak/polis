/**
 * Контракт модуля labor (D-45) — вход для остального кода: паспорт модуля и
 * Def внешних операций. Ar, ArDef и схемы entity сюда не входят.
 */

/** Кто: сборка приложения и `dependsOn` других модулей. Зачем: паспорт модуля. */
export { LaborModuleDef } from './labor.module';
/** Кто: сборка приложения. Зачем: прогнать запись командой. */
export { RecordWorkJobDef } from './work/job/record-work.job';
/** Кто: транспорт. Зачем: показать, что сделано по проекту. */
export { ListWorkUcDef } from './work/uc/list-work.uc';
