/**
 * Контракт модуля labor (D-45) — вход для остального кода: паспорт модуля,
 * Def внешних операций и ошибки. Ar, ArDef и схемы entity сюда не входят.
 */

/** Кто: сборка приложения и `dependsOn` других модулей. Зачем: паспорт модуля. */
export { LaborModuleDef } from './labor.module';
/** Кто: сборка приложения, процесс `work-record`. Зачем: прогнать запись командой. */
export { RecordWorkJobDef } from './work/job/record-work.job';
/** Кто: транспорт. Зачем: показать, что сделано по проекту за промежуток. */
export { GetProjectWorkUcDef } from './work/uc/get-project-work.uc';
/** Кто: транспорт. Зачем: показать запись с подробностями и временем. */
export { GetWorkUcDef } from './work/uc/get-work.uc';
/** Кто: транспорт, процесс `work-record`. Зачем: скрыть свою запись. */
export { HideWorkUcDef } from './work/uc/hide-work.uc';
/** Кто: транспорт. Зачем: показать записи проекта или темы. */
export { ListWorkUcDef } from './work/uc/list-work.uc';
/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { WorkErrors } from './work/work.errors';
