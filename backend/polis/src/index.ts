// Вход пакета реализации polis для корня сборки (ARC-07, D-52): фабрика
// модуля и репозитории. UC, ER и Job снаружи не видны.
export { PolisJsonRepo } from './infra/polis.json-repo';
export type { PolisRepo } from './polis/polis.repo';
export { createPolisModule, type PolisDeps } from './polis.module';
// gen:exports
