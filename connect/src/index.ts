/** Вход `open-polis/connect`: подключить компании polis, их проекты, работу, отчёты, анкеты, историю, список приложений и события. */
export type { WorkExample } from '@polis/be-labor';
export type { CompanyExample, PersonExample } from '@polis/be-polis';
export {
  apps,
  type CompaniesSource,
  closeDueRounds,
  company,
  history,
  labor,
  type OpenPolisSource,
  type ProjectExample,
  polis,
  project,
  projects,
  questionnaires,
  reports,
  type ServiceSource,
} from './open-polis';
export { polisEvents } from './polis-events';
