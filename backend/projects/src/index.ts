// Вход пакета реализации projects для корня сборки (ARC-07, D-52): фабрика
// модуля, репозитории и примеры проектов. UC, ER и Job снаружи не видны.
export { ProjectJsonRepo } from './infra/project.json-repo';
export { ProjectMemoryRepo } from './infra/project.memory-repo';
export { TaskJsonRepo } from './infra/task.json-repo';
export { TaskMemoryRepo } from './infra/task.memory-repo';
export type { ProjectRepo } from './project/project.repo';
export {
  type ProjectExample,
  ProjectExamples,
  type StageExample,
} from './project/project-example';
export { createProjectsModule, type ProjectsDeps } from './projects.module';
export type { TaskRepo } from './task/task.repo';
// gen:exports
