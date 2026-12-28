/**
 * Контракт модуля history (D-45) — вход для остального кода: паспорт модуля,
 * Def внешних операций и ошибки. Ar, ArDef и схемы entity сюда не входят.
 */

/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { HistoryErrors } from './history/history.errors';
/** Кто: транспорт; `External…` — другие приложения. Зачем: что менялось в компании, проекте или задаче. */
export {
  ExternalGetHistoryUcDef,
  GetHistoryUcDef,
} from './history/uc/get-history.uc';
/** Кто: сборка приложения; `External…` — пакет `open-polis`. Зачем: паспорт модуля. */
export {
  ExternalHistoryModuleDef,
  HistoryModuleDef,
} from './history.module';
