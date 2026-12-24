// Вход пакета реализации labor для корня сборки (ARC-07, D-52): фабрика
// модуля и хранилище. UC и Job снаружи не видны.
export { WorkSqliteRepo } from './infra/work.sqlite-repo';
export { createLaborModule, type LaborDeps } from './labor.module';
export type { WorkRepo } from './work/work.repo';
// gen:exports
