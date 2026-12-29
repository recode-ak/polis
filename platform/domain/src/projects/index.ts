// API домена модуля projects для своего пакета реализации (включая контракт).

export * from './contract';
export { Acceptors, Company, PolisPeople } from './project/company';
export { GoalTree } from './project/goal-tree';
export { NO_PROGRESS, NO_STAGES } from './project/past-stages';
export { ProjectAr, ProjectArDef } from './project/project.ar';
export type { InsideGoal } from './project/project.ar.types';
export { ProjectRules } from './project/project.rules';
export {
  type AppTask,
  type AssignTask,
  type ChangeTask,
  type CreateTask,
  isOpenState,
  TaskAr,
  TaskArDef,
  type TaskGoal,
} from './task/task.ar';
export { TaskRules } from './task/task.rules';
// gen:exports
