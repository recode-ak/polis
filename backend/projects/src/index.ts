// Вход пакета реализации projects для корня сборки (ARC-07, D-52): фабрика
// модуля и репозитории. UC, ER и Job снаружи не видны.
export { ProjectJsonRepo } from './infra/project.json-repo';
export type { ProjectRepo } from './project/project.repo';
export { createProjectsModule, type ProjectsDeps } from './projects.module';
// gen:exports
