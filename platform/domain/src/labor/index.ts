// API домена модуля labor для своего пакета реализации (включая контракт).

export * from './contract';
export { goalsInside } from './work/goals-inside';
export { ProjectStages } from './work/project-stages';
export { ProjectWork } from './work/project-work';
export { type CreateWork, WorkAr, WorkArDef } from './work/work.ar';
export { type Period, WorkTime } from './work/work-time';
// gen:exports
