/**
 * Контракт модуля projects (D-45) — вход для остального кода: паспорт модуля,
 * Def внешних операций, события и ошибки. Ar, Policy, ArDef и схемы entity
 * сюда не входят.
 */

/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { ProjectErrors } from './project/project.errors';
/** Кто: «История». Зачем: записи проекта — это его события. */
export { ProjectEvents } from './project/project.events';
/** Кто: сборка; другие приложения. Зачем: вести о проекте соседям и их маршрут. */
export { ProjectNoticeEvents } from './project/project-notice.events';
/** Кто: транспорт; `External…` — другие приложения. Зачем: принять вложенную цель. */
export {
  AcceptGoalUcDef,
  ExternalAcceptGoalUcDef,
} from './project/uc/accept-goal.uc';
/** Кто: транспорт, процесс `stage-acceptance`; `External…` — другие приложения. Зачем: принять стадию. */
export {
  AcceptStageUcDef,
  ExternalAcceptStageUcDef,
} from './project/uc/accept-stage.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: завести цель внутри цели. */
export { AddGoalUcDef, ExternalAddGoalUcDef } from './project/uc/add-goal.uc';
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
/** Кто: транспорт; `External…` — другие приложения. Зачем: чем полис занят сейчас. */
export {
  ExternalGetCurrentUcDef,
  GetCurrentUcDef,
} from './project/uc/get-current.uc';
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
/** Временно, 270. Кто: `External…` — школа, без человека. Зачем: перенести прошлую цель. */
export {
  ExternalImportGoalUcDef,
  ImportGoalUcDef,
} from './project/uc/import-goal.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: вложенные цели полиса, что ждут приёмки или доделки. */
export {
  ExternalListAwaitingGoalsUcDef,
  ListAwaitingGoalsUcDef,
} from './project/uc/list-awaiting-goals.uc';
/** Кто: «Отчётность». Зачем: какими делами управляет полис и как зовут их стадии. */
export { ListDealsUcDef } from './project/uc/list-deals.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: вложенные цели внутри цели или полиса. */
export {
  ExternalListNestedGoalsUcDef,
  ListNestedGoalsUcDef,
} from './project/uc/list-nested-goals.uc';
export { ListOpenProjectsUcDef } from './project/uc/list-open-projects.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: проекты компании. */
export {
  ExternalListProjectsUcDef,
  ListProjectsUcDef,
} from './project/uc/list-projects.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: переместить цель в «Текущие» или в «Дела». */
export {
  ExternalMoveProjectUcDef,
  MoveProjectUcDef,
} from './project/uc/move-project.uc';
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
/** Кто: транспорт; `External…` — другие приложения. Зачем: вернуть вложенную цель. */
export {
  ExternalReturnGoalUcDef,
  ReturnGoalUcDef,
} from './project/uc/return-goal.uc';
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
/** Кто: транспорт; `External…` — другие приложения. Зачем: начать вложенную цель. */
export {
  ExternalStartGoalUcDef,
  StartGoalUcDef,
} from './project/uc/start-goal.uc';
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
/** Кто: транспорт; `External…` — другие приложения. Зачем: сдать вложенную цель. */
export {
  ExternalSubmitGoalUcDef,
  SubmitGoalUcDef,
} from './project/uc/submit-goal.uc';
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
/** Кто: транспорт, другие приложения. Зачем: ветвление по коду отказа. */
export { TaskErrors } from './task/task.errors';
/** Кто: «История». Зачем: записи задачи — это её события. */
export { TaskEvents } from './task/task.events';
/** Кто: сборка; другие приложения. Зачем: вести о задаче соседям и их маршрут. */
export { TaskNoticeEvents } from './task/task-notice.events';
/** Кто: транспорт; `External…` — другие приложения. Зачем: поручить задачу другим. */
export {
  AssignTaskUcDef,
  ExternalAssignTaskUcDef,
} from './task/uc/assign-task.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: отменить задачу. */
export {
  CancelTaskUcDef,
  ExternalCancelTaskUcDef,
} from './task/uc/cancel-task.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: исправить задачу. */
export {
  ChangeTaskUcDef,
  ExternalChangeTaskUcDef,
} from './task/uc/change-task.uc';
/** Кто: `External…` — другие приложения, без человека. Зачем: закрыть свою задачу людям. */
export {
  CloseAppTaskUcDef,
  ExternalCloseAppTaskUcDef,
} from './task/uc/close-app-task.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: выполнить задачу. */
export {
  CompleteTaskUcDef,
  ExternalCompleteTaskUcDef,
} from './task/uc/complete-task.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: поставить задачу. */
export {
  CreateTaskUcDef,
  ExternalCreateTaskUcDef,
} from './task/uc/create-task.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: отказаться от задачи. */
export {
  DeclineTaskUcDef,
  ExternalDeclineTaskUcDef,
} from './task/uc/decline-task.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: стереть свои слова о сделанном. */
export {
  EraseTaskWordsUcDef,
  ExternalEraseTaskWordsUcDef,
} from './task/uc/erase-task-words.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: задача сейчас. */
export {
  ExternalGetTaskUcDef,
  GetTaskUcDef,
} from './task/uc/get-task.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: открытые задачи приложения. */
export {
  ExternalListAppTasksUcDef,
  ListAppTasksUcDef,
} from './task/uc/list-app-tasks.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: что человек поручил. */
export {
  ExternalListAuthoredTasksUcDef,
  ListAuthoredTasksUcDef,
} from './task/uc/list-authored-tasks.uc';
/** Кто: «Отчётность». Зачем: поручения, закрытые выполненными за промежуток, со словами. */
export { ListDoneTasksUcDef } from './task/uc/list-done-tasks.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: открытые задачи человека. */
export {
  ExternalListPersonTasksUcDef,
  ListPersonTasksUcDef,
} from './task/uc/list-person-tasks.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: задачи полиса или одной цели. */
export {
  ExternalListTasksUcDef,
  ListTasksUcDef,
} from './task/uc/list-tasks.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: переместить задачу. */
export {
  ExternalMoveTaskUcDef,
  MoveTaskUcDef,
} from './task/uc/move-task.uc';
/** Кто: `External…` — другие приложения, без человека. Зачем: открыть или поправить свою задачу людям. */
export {
  ExternalOpenAppTaskUcDef,
  OpenAppTaskUcDef,
} from './task/uc/open-app-task.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: сказать или исправить слова о сделанном. */
export {
  ExternalSayTaskWordsUcDef,
  SayTaskWordsUcDef,
} from './task/uc/say-task-words.uc';
/** Кто: `External…` — другие приложения, без человека. Зачем: привести свои задачи к списку. */
export {
  ExternalSyncAppTasksUcDef,
  SyncAppTasksUcDef,
} from './task/uc/sync-app-tasks.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: взять задачу из списка. */
export {
  ExternalTakeTaskUcDef,
  TakeTaskUcDef,
} from './task/uc/take-task.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: сделать задачу целью. */
export {
  ExternalTurnIntoGoalUcDef,
  TurnIntoGoalUcDef,
} from './task/uc/turn-into-goal.uc';
