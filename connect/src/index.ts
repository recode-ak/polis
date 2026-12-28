/** Вход `open-polis/connect`: подключить компании polis, их проекты, работу, отчёты, историю, список приложений и события. */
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
  reports,
  type ServiceSource,
} from './open-polis';
export { polisEvents } from './polis-events';
