/**
 * Контракт модуля polis (D-45) — вход для остального кода: паспорт модуля,
 * Def внешних операций и ошибки. Ar, Policy, ArDef и схемы entity сюда не
 * входят.
 */

/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { PolisErrors } from './polis/polis.errors';
/** Кто: транспорт, процесс `membership`. Зачем: принять человека. */
export { AcceptMemberUcDef } from './polis/uc/accept-member.uc';
/** Кто: транспорт. Зачем: исправить слова основания. */
export { CorrectBasisUcDef } from './polis/uc/correct-basis.uc';
/** Кто: транспорт. Зачем: изменить описание. */
export { DescribePolisUcDef } from './polis/uc/describe-polis.uc';
/** Кто: транспорт, процесс `membership`. Зачем: исключить. */
export { ExcludeMemberUcDef } from './polis/uc/exclude-member.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: компания сейчас. */
export {
  ExternalGetPolisUcDef,
  GetPolisUcDef,
} from './polis/uc/get-polis.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: записи компании по порядку. */
export {
  ExternalGetPolisHistoryUcDef,
  GetPolisHistoryUcDef,
} from './polis/uc/get-polis-history.uc';
/** Кто: транспорт, процесс `membership`. Зачем: дать голос. */
export { GrantVoiceUcDef } from './polis/uc/grant-voice.uc';
/** Кто: транспорт, процесс `membership`. Зачем: выйти самому. */
export { LeavePolisUcDef } from './polis/uc/leave-polis.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: все компании. */
export {
  ExternalListPolisesUcDef,
  ListPolisesUcDef,
} from './polis/uc/list-polises.uc';
/** Кто: транспорт. Зачем: завести компанию. */
export { RegisterPolisUcDef } from './polis/uc/register-polis.uc';
/** Кто: транспорт. Зачем: сменить имя. */
export { RenamePolisUcDef } from './polis/uc/rename-polis.uc';
/** Кто: транспорт, процесс `membership`. Зачем: снять голос. */
export { RevokeVoiceUcDef } from './polis/uc/revoke-voice.uc';
/** Кто: транспорт. Зачем: записать, как получают голос. */
export { SetVoicePathUcDef } from './polis/uc/set-voice-path.uc';
/** Кто: сборка приложения и `dependsOn` других модулей; `External…` — пакет `open-polis`. Зачем: паспорт модуля. */
export { ExternalPolisModuleDef, PolisModuleDef } from './polis.module';
