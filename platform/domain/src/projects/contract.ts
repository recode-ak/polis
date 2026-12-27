/**
 * Контракт модуля projects (D-45) — вход для остального кода: паспорт модуля,
 * Def внешних операций, события и ошибки. Ar, Policy, ArDef и схемы entity
 * сюда не входят.
 */

/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { ProjectErrors } from './project/project.errors';
/** Кто: «История». Зачем: записи проекта — это его события. */
export { ProjectEvents } from './project/project.events';
/** Кто: транспорт, процесс `stage-acceptance`; `External…` — другие приложения. Зачем: принять стадию. */
export {
  AcceptStageUcDef,
  ExternalAcceptStageUcDef,
} from './project/uc/accept-stage.uc';
/** Кто: транспорт, процесс `stage-acceptance`; `External…` — другие приложения. Зачем: добавить стадию. */
export {
  AddStageUcDef,
  ExternalAddStageUcDef,
} from './project/uc/add-stage.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: назвать, сменить или снять принимающего. */
export {
  AssignAcceptorUcDef,
  ExternalAssignAcceptorUcDef,
} from './project/uc/assign-acceptor.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: сменить руководителя проекта. */
export {
  AssignManagerUcDef,
  ExternalAssignManagerUcDef,
} from './project/uc/assign-manager.uc';
/** Кто: транспорт, процесс `stage-acceptance`; `External…` — другие приложения. Зачем: отменить проект. */
export {
  CancelProjectUcDef,
  ExternalCancelProjectUcDef,
} from './project/uc/cancel-project.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: сменить вид полиса, закрыв его дело. */
export {
  ChangePolisKindUcDef,
  ExternalChangePolisKindUcDef,
} from './project/uc/change-polis-kind.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: изменить проект. */
export {
  ChangeProjectUcDef,
  ExternalChangeProjectUcDef,
} from './project/uc/change-project.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: изменить стадию. */
export {
  ChangeStageUcDef,
  ExternalChangeStageUcDef,
} from './project/uc/change-stage.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: закрыть проект выполненным. */
export {
  CompleteProjectUcDef,
  ExternalCompleteProjectUcDef,
} from './project/uc/complete-project.uc';
/** Кто: транспорт, другие приложения. Зачем: исправить слова своей записи. */
export { CorrectWordsUcDef } from './project/uc/correct-words.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: завести проект. */
export {
  CreateProjectUcDef,
  ExternalCreateProjectUcDef,
} from './project/uc/create-project.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: проект сейчас. */
export {
  ExternalGetProjectUcDef,
  GetProjectUcDef,
} from './project/uc/get-project.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: дать цели свой полис. */
export {
  ExternalGiveOwnPolisUcDef,
  GiveOwnPolisUcDef,
} from './project/uc/give-own-polis.uc';
export { ListOpenProjectsUcDef } from './project/uc/list-open-projects.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: проекты компании. */
export {
  ExternalListProjectsUcDef,
  ListProjectsUcDef,
} from './project/uc/list-projects.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: перенести срок стадии. */
export {
  ExternalMoveStageDueUcDef,
  MoveStageDueUcDef,
} from './project/uc/move-stage-due.uc';
/** Кто: транспорт, процесс `stage-acceptance`; `External…` — другие приложения. Зачем: убрать стадию. */
export {
  ExternalRemoveStageUcDef,
  RemoveStageUcDef,
} from './project/uc/remove-stage.uc';
/** Кто: транспорт, процесс `stage-acceptance`; `External…` — другие приложения. Зачем: вернуть сданную стадию. */
export {
  ExternalReturnStageUcDef,
  ReturnStageUcDef,
} from './project/uc/return-stage.uc';
/** Кто: транспорт, процесс `stage-acceptance`; `External…` — другие приложения. Зачем: разделить стадию. */
export {
  ExternalSplitStageUcDef,
  SplitStageUcDef,
} from './project/uc/split-stage.uc';
/** Кто: транспорт, процесс `stage-acceptance`; `External…` — другие приложения. Зачем: начать стадию. */
export {
  ExternalStartStageUcDef,
  StartStageUcDef,
} from './project/uc/start-stage.uc';
/** Кто: транспорт, процесс `stage-acceptance`; `External…` — другие приложения. Зачем: остановить проект. */
export {
  ExternalStopProjectUcDef,
  StopProjectUcDef,
} from './project/uc/stop-project.uc';
/** Кто: транспорт, процесс `stage-acceptance`; `External…` — другие приложения. Зачем: сдать стадию. */
export {
  ExternalSubmitStageUcDef,
  SubmitStageUcDef,
} from './project/uc/submit-stage.uc';
/** Кто: транспорт. Зачем: передать проект другому полису. */
export { TransferProjectUcDef } from './project/uc/transfer-project.uc';
/** Кто: сборка приложения и `dependsOn` других модулей; `External…` — пакет `open-polis`. Зачем: паспорт модуля. */
export {
  ExternalProjectsModuleDef,
  ProjectsModuleDef,
} from './projects.module';
