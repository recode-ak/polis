/**
 * Контракт модуля apps (D-45) — вход для остального кода: паспорт модуля и Def
 * внешней операции. ArDef и схема состояния сюда не входят.
 */

/** Кто: транспорт, другие приложения. Зачем: какие приложения бывают. */
export { ListAppsUcDef } from './app/uc/list-apps.uc';
/** Кто: сборка приложения; `External…` — пакет `open-polis`. Зачем: паспорт модуля. */
export { AppsModuleDef, ExternalAppsModuleDef } from './apps.module';
