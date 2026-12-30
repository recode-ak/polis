/**
 * Контракт модуля questionnaires (D-45) — вход для остального кода: паспорт
 * модуля, Def внешних операций, ошибки и весть. Ar, ArDef и схемы entity сюда
 * не входят.
 */

/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { AnswerErrors } from './answer/answer.errors';
/** Кто: транспорт; `External…` — другие приложения. Зачем: стереть ответ. */
export {
  EraseAnswerUcDef,
  ExternalEraseAnswerUcDef,
} from './answer/uc/erase-answer.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: показать человеку его ответ. */
export {
  ExternalGetMyAnswerUcDef,
  GetMyAnswerUcDef,
} from './answer/uc/get-my-answer.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: прочесть, что сказали о людях. */
export {
  ExternalListPersonAnswersUcDef,
  ListPersonAnswersUcDef,
} from './answer/uc/list-person-answers.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: отметить, о ком скажут. */
export {
  ExternalMarkPeopleUcDef,
  MarkPeopleUcDef,
} from './answer/uc/mark-people.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: поправить законченный ответ. */
export {
  ExternalReviseAnswerUcDef,
  ReviseAnswerUcDef,
} from './answer/uc/revise-answer.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: сохранить ответ на вопрос. */
export {
  ExternalSaveAnswerUcDef,
  SaveAnswerUcDef,
} from './answer/uc/save-answer.uc';
/** Кто: реестр модулей сборки. Зачем: паспорт модуля; `External…` — договор для других приложений. */
export {
  ExternalQuestionnairesModuleDef,
  QuestionnairesModuleDef,
} from './questionnaires.module';
/** Кто: расписание сборки. Зачем: Def задания, которое кончает круги. */
export { CloseDueRoundsJobDef } from './round/job/close-due-rounds.job';
/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { RoundErrors } from './round/round.errors';
/** Кто: база модуля и пакет `open-polis`. Зачем: весть, что круг закрыт. */
export { RoundNoticeEvents } from './round/round-notice.events';
/** Кто: транспорт; `External…` — другие приложения. Зачем: закрыть круг раньше. */
export {
  CloseRoundUcDef,
  ExternalCloseRoundUcDef,
} from './round/uc/close-round.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: стереть своё слово. */
export {
  EraseOwnWordUcDef,
  ExternalEraseOwnWordUcDef,
} from './round/uc/erase-own-word.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: закончить ответ. */
export {
  ExternalFinishAnswerUcDef,
  FinishAnswerUcDef,
} from './round/uc/finish-answer.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: прочесть круг и ответы. */
export { ExternalGetRoundUcDef, GetRoundUcDef } from './round/uc/get-round.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: узнать, кому напомнить. */
export {
  ExternalListRoundProgressUcDef,
  ListRoundProgressUcDef,
} from './round/uc/list-round-progress.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: найти круги. */
export {
  ExternalListRoundsUcDef,
  ListRoundsUcDef,
} from './round/uc/list-rounds.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: спросить людей. */
export {
  ExternalOpenRoundUcDef,
  OpenRoundUcDef,
} from './round/uc/open-round.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: ответить на сказанное о себе. */
export {
  ExternalSayOwnWordUcDef,
  SayOwnWordUcDef,
} from './round/uc/say-own-word.uc';
// gen:exports
