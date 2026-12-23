// Вход пакета реализации polis для корня сборки (ARC-07, D-52): фабрика
// модуля, репозитории и примеры компаний. UC, ER и Job снаружи не видны.
export { PolisJsonRepo } from './infra/polis.json-repo';
export { PolisMemoryRepo } from './infra/polis.memory-repo';
export {
  type CompanyExample,
  CompanyExamples,
  type PersonExample,
} from './polis/company-example';
export type { PolisRepo } from './polis/polis.repo';
export { createPolisModule, type PolisDeps } from './polis.module';
// gen:exports
