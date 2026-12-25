/**
 * Контракт модуля projects (D-45) — вход для остального кода: паспорт модуля,
 * Def внешних операций и ошибки. Ar, Policy, ArDef и схемы entity сюда не
 * входят.
 */

/** Кто: транспорт. Зачем: ветвление по коду отказа. */
export { ProjectErrors } from './project/project.errors';
/** Кто: транспорт, процесс `stage-acceptance`. Зачем: принять стадию. */
export { AcceptStageUcDef } from './project/uc/accept-stage.uc';
/** Кто: транспорт, процесс `stage-acceptance`. Зачем: добавить стадию. */
export { AddStageUcDef } from './project/uc/add-stage.uc';
/** Кто: транспорт. Зачем: сменить ведущего. */
export { AssignManagerUcDef } from './project/uc/assign-manager.uc';
/** Кто: транспорт. Зачем: изменить проект. */
export { ChangeProjectUcDef } from './project/uc/change-project.uc';
/** Кто: транспорт. Зачем: изменить стадию. */
export { ChangeStageUcDef } from './project/uc/change-stage.uc';
/** Кто: транспорт. Зачем: закрыть проект выполненным. */
export { CompleteProjectUcDef } from './project/uc/complete-project.uc';
/** Кто: транспорт. Зачем: подключить репозиторий. */
export { ConnectRepoUcDef } from './project/uc/connect-repo.uc';
/** Кто: транспорт. Зачем: исправить слова своей записи. */
export { CorrectWordsUcDef } from './project/uc/correct-words.uc';
/** Кто: транспорт. Зачем: завести проект. */
export { CreateProjectUcDef } from './project/uc/create-project.uc';
/** Кто: транспорт. Зачем: отключить репозиторий. */
export { DisconnectRepoUcDef } from './project/uc/disconnect-repo.uc';
/** Кто: «Артефакты». Зачем: к какому проекту отнести работу в репозитории. */
export { FindProjectsByReposUcDef } from './project/uc/find-projects-by-repos.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: проект сейчас. */
export {
  ExternalGetProjectUcDef,
  GetProjectUcDef,
} from './project/uc/get-project.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: что менялось в проекте. */
export {
  ExternalGetProjectHistoryUcDef,
  GetProjectHistoryUcDef,
} from './project/uc/get-project-history.uc';
export { ListOpenProjectsUcDef } from './project/uc/list-open-projects.uc';
/** Кто: транспорт; `External…` — другие приложения. Зачем: проекты компании. */
export {
  ExternalListProjectsUcDef,
  ListProjectsUcDef,
} from './project/uc/list-projects.uc';
/** Кто: транспорт. Зачем: перенести срок стадии. */
export { MoveStageDueUcDef } from './project/uc/move-stage-due.uc';
/** Кто: транспорт, процесс `stage-acceptance`. Зачем: убрать стадию. */
export { RemoveStageUcDef } from './project/uc/remove-stage.uc';
/** Кто: транспорт, процесс `stage-acceptance`. Зачем: вернуть сданную стадию. */
export { ReturnStageUcDef } from './project/uc/return-stage.uc';
/** Кто: транспорт, процесс `stage-acceptance`. Зачем: разделить стадию. */
export { SplitStageUcDef } from './project/uc/split-stage.uc';
/** Кто: транспорт, процесс `stage-acceptance`. Зачем: начать стадию. */
export { StartStageUcDef } from './project/uc/start-stage.uc';
/** Кто: транспорт, процесс `stage-acceptance`. Зачем: остановить проект. */
export { StopProjectUcDef } from './project/uc/stop-project.uc';
/** Кто: транспорт, процесс `stage-acceptance`. Зачем: сдать стадию. */
export { SubmitStageUcDef } from './project/uc/submit-stage.uc';
/** Кто: сборка приложения и `dependsOn` других модулей; `External…` — пакет `open-polis`. Зачем: паспорт модуля. */
export {
  ExternalProjectsModuleDef,
  ProjectsModuleDef,
} from './projects.module';
