/**
 * Контракт модуля traps (D-45) — вход для остального кода: паспорт модуля,
 * Def внешних операций и ошибки. Ar, ArDef и схемы entity сюда не входят.
 */

/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { TrapErrors } from './trap/trap.errors';
/** Кто: транспорт. Зачем: дополнить или исправить ловушку. */
export { EditTrapUcDef } from './trap/uc/edit-trap.uc';
/** Кто: транспорт. Зачем: найти ловушку по тексту ошибки. */
export { FindTrapsUcDef } from './trap/uc/find-traps.uc';
/** Кто: транспорт. Зачем: показать ловушку целиком. */
export { OpenTrapUcDef } from './trap/uc/open-trap.uc';
/** Кто: транспорт. Зачем: убрать из поиска неверную. */
export { OutdateTrapUcDef } from './trap/uc/outdate-trap.uc';
/** Кто: транспорт. Зачем: записать новую ловушку. */
export { RecordTrapUcDef } from './trap/uc/record-trap.uc';
/** Кто: сборка приложения. Зачем: паспорт модуля. */
export { TrapsModuleDef } from './traps.module';
