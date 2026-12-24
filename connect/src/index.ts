/** Вход `open-polis/connect`: подключить компании polis, их проекты и работу. */
export type { WorkExample } from '@polis/be-labor';
export type { CompanyExample, PersonExample } from '@polis/be-polis';
export type { StageExample } from '@polis/be-projects';
export {
  type CompaniesSource,
  company,
  labor,
  type OpenPolisSource,
  type ProjectExample,
  polis,
  project,
  projects,
  type ServiceSource,
} from './open-polis';
