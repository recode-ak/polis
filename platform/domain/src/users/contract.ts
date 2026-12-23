/**
 * Контракт модуля users (D-45) — вход для остального кода: паспорт модуля
 * и Def внешней операции. Ar, ArDef и схемы entity сюда не входят.
 */

/** Кто: операции `polis`. Зачем: имена людей и проверка, что человек есть. */
export { GetPeopleUcDef, type People } from './user/uc/get-people.uc';
/** Кто: сборка приложения и `dependsOn` других модулей. Зачем: паспорт модуля. */
export { UsersModuleDef } from './users.module';
