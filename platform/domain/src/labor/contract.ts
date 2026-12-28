/**
 * Контракт модуля labor (D-45) — вход для остального кода: паспорт модуля,
 * Def внешних операций и ошибки. Ar, ArDef и схемы entity сюда не входят.
 */

/** Кто: сборка приложения и `dependsOn` других модулей; `External…` — пакет `open-polis`. Зачем: паспорт модуля. */
export { ExternalLaborModuleDef, LaborModuleDef } from './labor.module';
/** Кто: сборка приложения, процесс `work-record`. Зачем: прогнать запись командой. */
export { RecordWorkJobDef } from './work/job/record-work.job';
/** Кто: транспорт; `External…` — другие приложения. Зачем: показать, что сделано по проекту за промежуток. */
export {
  ExternalGetProjectWorkUcDef,
  GetProjectWorkUcDef,
} from './work/uc/get-project-work.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: показать запись с подробностями и временем. */
export {
  ExternalGetWorkUcDef,
  GetWorkUcDef,
} from './work/uc/get-work.uc';
/** Кто: транспорт, процесс `work-record`. Зачем: скрыть свою запись. */
export { HideWorkUcDef } from './work/uc/hide-work.uc';
/** Кто: «Отчётность». Зачем: сделанное по делам за промежуток, со словами. */
export { ListDoneWorkUcDef } from './work/uc/list-done-work.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: показать записи проекта или темы. */
export {
  ExternalListWorkUcDef,
  ListWorkUcDef,
} from './work/uc/list-work.uc';
/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { WorkErrors } from './work/work.errors';
