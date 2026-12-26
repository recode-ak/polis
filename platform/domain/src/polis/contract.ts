/**
 * Контракт модуля polis (D-45) — вход для остального кода: паспорт модуля,
 * Def внешних операций, события и ошибки. Ar, Policy, ArDef и схемы entity
 * сюда не входят.
 */

/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { PolisErrors } from './polis/polis.errors';
/** Кто: «История». Зачем: записи компании — это её события. */
export { PolisEvents } from './polis/polis.events';
/** Кто: транспорт, процесс `membership`; `External…` — другие приложения. Зачем: принять человека. */
export {
  AcceptMemberUcDef,
  ExternalAcceptMemberUcDef,
} from './polis/uc/accept-member.uc';
/** Кто: транспорт, другие приложения. Зачем: взять в организаторы. */
export { AddOrganizerUcDef } from './polis/uc/add-organizer.uc';
/** Кто: транспорт, другие приложения. Зачем: сменить руководителя. */
export { ChangeLeaderUcDef } from './polis/uc/change-leader.uc';
/** Кто: транспорт, другие приложения. Зачем: исправить слова основания. */
export { CorrectBasisUcDef } from './polis/uc/correct-basis.uc';
/** Кто: транспорт, другие приложения. Зачем: изменить описание. */
export { DescribePolisUcDef } from './polis/uc/describe-polis.uc';
/** Кто: транспорт, процесс `membership`, другие приложения. Зачем: исключить. */
export { ExcludeMemberUcDef } from './polis/uc/exclude-member.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: завести полис внутри другого. */
export {
  ExternalFoundPolisUcDef,
  FoundPolisUcDef,
} from './polis/uc/found-polis.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: полис сейчас и кто внутри. */
export {
  ExternalGetPolisUcDef,
  GetPolisUcDef,
} from './polis/uc/get-polis.uc';
/** Кто: транспорт, процесс `membership`, другие приложения. Зачем: дать голос. */
export { GrantVoiceUcDef } from './polis/uc/grant-voice.uc';
/** Кто: транспорт, процесс `membership`, другие приложения. Зачем: выйти самому. */
export { LeavePolisUcDef } from './polis/uc/leave-polis.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: все компании. */
export {
  ExternalListPolisesUcDef,
  ListPolisesUcDef,
} from './polis/uc/list-polises.uc';
/** Кто: транспорт. Зачем: завести компанию. */
export { RegisterPolisUcDef } from './polis/uc/register-polis.uc';
/** Кто: транспорт, другие приложения. Зачем: вывести из организаторов. */
export { RemoveOrganizerUcDef } from './polis/uc/remove-organizer.uc';
/** Кто: транспорт, другие приложения. Зачем: сменить имя. */
export { RenamePolisUcDef } from './polis/uc/rename-polis.uc';
/** Кто: транспорт, процесс `membership`, другие приложения. Зачем: снять голос. */
export { RevokeVoiceUcDef } from './polis/uc/revoke-voice.uc';
/** Кто: транспорт. Зачем: назвать приложение, которое ведёт полис. */
export { SetOwnerAppUcDef } from './polis/uc/set-owner-app.uc';
/** Кто: транспорт, другие приложения. Зачем: записать, как получают голос. */
export { SetVoicePathUcDef } from './polis/uc/set-voice-path.uc';
/** Кто: сборка приложения и `dependsOn` других модулей; `External…` — пакет `open-polis`. Зачем: паспорт модуля. */
export { ExternalPolisModuleDef, PolisModuleDef } from './polis.module';
