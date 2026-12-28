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
/** Кто: транспорт; `External…` — другие приложения. Зачем: добавить участника. */
export {
  AddParticipantUcDef,
  ExternalAddParticipantUcDef,
} from './polis/uc/add-participant.uc';
/** Кто: транспорт, другие приложения. Зачем: сменить руководителя. */
export { ChangeLeaderUcDef } from './polis/uc/change-leader.uc';
/** Кто: транспорт, другие приложения. Зачем: закрыть набор. */
export { CloseEnrollmentUcDef } from './polis/uc/close-enrollment.uc';
/** Кто: «Проекты». Зачем: закрыть полис вслед за его проектом. */
export { ClosePolisUcDef } from './polis/uc/close-polis.uc';
/** Кто: транспорт, другие приложения. Зачем: исправить слова основания. */
export { CorrectBasisUcDef } from './polis/uc/correct-basis.uc';
/** Кто: транспорт, другие приложения. Зачем: изменить описание. */
export { DescribePolisUcDef } from './polis/uc/describe-polis.uc';
/** Кто: транспорт, другие приложения. Зачем: прекратить участие. */
export { EndParticipationUcDef } from './polis/uc/end-participation.uc';
/** Кто: транспорт, другие приложения. Зачем: войти в полис из его родителя. */
export { EnterPolisUcDef } from './polis/uc/enter-polis.uc';
/** Кто: транспорт, процесс `membership`, другие приложения. Зачем: исключить. */
export { ExcludeMemberUcDef } from './polis/uc/exclude-member.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: завести полис внутри другого. */
export {
  ExternalFoundPolisUcDef,
  FoundPolisUcDef,
} from './polis/uc/found-polis.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: участники полиса, и ушедшие. */
export {
  ExternalGetParticipantsUcDef,
  GetParticipantsUcDef,
} from './polis/uc/get-participants.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: полис сейчас и кто внутри. */
export {
  ExternalGetPolisUcDef,
  GetPolisUcDef,
} from './polis/uc/get-polis.uc';
/** Кто: транспорт, процесс `membership`, другие приложения. Зачем: дать голос. */
export { GrantVoiceUcDef } from './polis/uc/grant-voice.uc';
/** Кто: транспорт, другие приложения. Зачем: вступить в участники самому. */
export { JoinPolisUcDef } from './polis/uc/join-polis.uc';
/** Кто: транспорт, другие приложения. Зачем: уйти из участников самому. */
export { LeaveParticipationUcDef } from './polis/uc/leave-participation.uc';
/** Кто: транспорт, процесс `membership`, другие приложения. Зачем: выйти самому. */
export { LeavePolisUcDef } from './polis/uc/leave-polis.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: где человек участвует и участвовал. */
export {
  ExternalListPersonParticipationsUcDef,
  ListPersonParticipationsUcDef,
} from './polis/uc/list-person-participations.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: все компании. */
export {
  ExternalListPolisesUcDef,
  ListPolisesUcDef,
} from './polis/uc/list-polises.uc';
/** Кто: транспорт, другие приложения. Зачем: открыть набор. */
export { OpenEnrollmentUcDef } from './polis/uc/open-enrollment.uc';
/** Кто: транспорт. Зачем: завести компанию. */
export { RegisterPolisUcDef } from './polis/uc/register-polis.uc';
/** Кто: транспорт, другие приложения. Зачем: вывести из организаторов. */
export { RemoveOrganizerUcDef } from './polis/uc/remove-organizer.uc';
/** Кто: транспорт, другие приложения. Зачем: сменить имя. */
export { RenamePolisUcDef } from './polis/uc/rename-polis.uc';
/** Кто: транспорт, процесс `membership`, другие приложения. Зачем: снять голос. */
export { RevokeVoiceUcDef } from './polis/uc/revoke-voice.uc';
/** Кто: транспорт, другие приложения. Зачем: назвать итог участника. */
export { SetOutcomeUcDef } from './polis/uc/set-outcome.uc';
/** Кто: транспорт. Зачем: назвать приложение, которое ведёт полис. */
export { SetOwnerAppUcDef } from './polis/uc/set-owner-app.uc';
/** Кто: «Проекты». Зачем: сменить вид полиса вместе с его делом. */
export { SetPolisKindUcDef } from './polis/uc/set-polis-kind.uc';
/** Кто: транспорт, другие приложения. Зачем: записать, как получают голос. */
export { SetVoicePathUcDef } from './polis/uc/set-voice-path.uc';
/** Кто: сборка приложения и `dependsOn` других модулей; `External…` — пакет `open-polis`. Зачем: паспорт модуля. */
export { ExternalPolisModuleDef, PolisModuleDef } from './polis.module';
