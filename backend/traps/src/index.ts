// Вход пакета реализации traps для корня сборки (ARC-07, D-52): фабрика
// модуля и репозитории. UC, ER и Job снаружи не видны.
export { TrapSqliteRepo } from './infra/trap.sqlite-repo';
export type { TrapRepo } from './trap/trap.repo';
export { createTrapsModule, type TrapsDeps } from './traps.module';
// gen:exports
