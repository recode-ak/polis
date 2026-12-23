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
/** Кто: транспорт. Зачем: завести проект. */
export { CreateProjectUcDef } from './project/uc/create-project.uc';
/** Кто: транспорт. Зачем: проект сейчас. */
export { GetProjectUcDef } from './project/uc/get-project.uc';
/** Кто: транспорт, процесс `stage-acceptance`. Зачем: начать стадию. */
export { StartStageUcDef } from './project/uc/start-stage.uc';
/** Кто: транспорт, процесс `stage-acceptance`. Зачем: сдать стадию. */
export { SubmitStageUcDef } from './project/uc/submit-stage.uc';
/** Кто: сборка приложения и `dependsOn` других модулей. Зачем: паспорт модуля. */
export { ProjectsModuleDef } from './projects.module';
