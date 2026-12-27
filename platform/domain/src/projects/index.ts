// API домена модуля projects для своего пакета реализации (включая контракт).

export * from './contract';
export { Acceptors, Company, PolisPeople } from './project/company';
export { ProjectAr, ProjectArDef } from './project/project.ar';
export {
  type AssignTask,
  type ChangeTask,
  type CreateTask,
  TaskAr,
  TaskArDef,
  type TaskGoal,
} from './task/task.ar';
// gen:exports
