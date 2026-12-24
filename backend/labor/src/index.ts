// Вход пакета реализации labor для корня сборки (ARC-07, D-52): фабрика
// модуля, хранилище и примеры записей. UC и Job снаружи не видны.
export { WorkSqliteRepo } from './infra/work.sqlite-repo';
export { createLaborModule, type LaborDeps } from './labor.module';
export type { WorkRepo } from './work/work.repo';
export {
  type ProjectWorkExamples,
  type WorkExample,
  WorkExamples,
} from './work/work-example';
// gen:exports
