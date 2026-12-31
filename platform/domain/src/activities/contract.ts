/**
 * Контракт модуля activities (D-45) — вход для остального кода: паспорт
 * модуля, Def внешних операций и ошибки. Ar, ArDef и схемы entity сюда не
 * входят.
 */

/** Кто: реестр модулей сборки. Зачем: паспорт модуля; `External…` — договор для других приложений. */
export {
  ActivitiesModuleDef,
  ExternalActivitiesModuleDef,
} from './activities.module';
/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { ActivityErrors } from './activity/activity.errors';
/** Кто: транспорт; `External…` — другие приложения. Зачем: закончить мероприятие. */
export {
  CloseActivityUcDef,
  ExternalCloseActivityUcDef,
} from './activity/uc/close-activity.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: узнать, сколько людей звали и сколько они сделали. */
export {
  CountActivitiesUcDef,
  ExternalCountActivitiesUcDef,
} from './activity/uc/count-activities.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: править мероприятие. */
export {
  EditActivityUcDef,
  ExternalEditActivityUcDef,
} from './activity/uc/edit-activity.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: прочесть мероприятие. */
export {
  ExternalGetActivityUcDef,
  GetActivityUcDef,
} from './activity/uc/get-activity.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: дозвать людей. */
export {
  ExternalInviteToActivityUcDef,
  InviteToActivityUcDef,
} from './activity/uc/invite-to-activity.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: найти мероприятия, где зовут или ждут человека, и законченные. */
export {
  ExternalListActivitiesUcDef,
  ListActivitiesUcDef,
} from './activity/uc/list-activities.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: отметить человека. */
export {
  ExternalMarkActivityUcDef,
  MarkActivityUcDef,
} from './activity/uc/mark-activity.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: завести мероприятие. */
export {
  ExternalOpenActivityUcDef,
  OpenActivityUcDef,
} from './activity/uc/open-activity.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: человек говорит «меня не было». */
export {
  ExternalSayAbsentUcDef,
  SayAbsentUcDef,
} from './activity/uc/say-absent.uc';
// gen:exports
