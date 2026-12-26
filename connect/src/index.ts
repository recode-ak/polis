/** Вход `open-polis/connect`: подключить компании polis, их проекты, работу, историю и список приложений. */
export type { WorkExample } from '@polis/be-labor';
export type { CompanyExample, PersonExample } from '@polis/be-polis';
export type { StageExample } from '@polis/be-projects';
export {
  apps,
  type CompaniesSource,
  company,
  history,
  labor,
  type OpenPolisSource,
  type ProjectExample,
  polis,
  project,
  projects,
  type ServiceSource,
} from './open-polis';
