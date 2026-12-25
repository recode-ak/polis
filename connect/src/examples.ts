import { type WorkExample, WorkExamples } from '@polis/be-labor';
import { CompanyExamples } from '@polis/be-polis';
import {
  ProjectExamples,
  type ProjectExample as ProjectPlanExample,
} from '@polis/be-projects';
import type { Timestamp } from 'dmg-core';
import type { CompaniesSource } from './open-polis';

/** Проект с записями работы по нему. */
export type ProjectExample = ProjectPlanExample & {
  readonly work?: readonly WorkExample[];
};

/**
 * Примеры источника → то, что лежало бы у сервиса. Проект и записи по нему
 * пишут вместе, а держат их разные модули: здесь они расходятся. Негодный
 * пример — исключение.
 */
export function examplesOf(
  { companies, projects = [] }: CompaniesSource,
  now: Timestamp,
) {
  const people = new CompanyExamples(companies, now);
  const plans = projects.map(({ work: _, ...plan }) => plan);
  const made = new ProjectExamples(plans, companies, now);
  const { works } = new WorkExamples(
    projects.map(({ projectId, polisId, name, stages, work = [] }) => {
      // Компания есть: проект без неё не прошёл бы строкой выше.
      const members = companies
        .filter((company) => company.polisId === polisId)
        .flatMap(({ leader, members = [] }) => [leader, ...members])
        .map(({ personId }) => personId);
      const started = (stages ?? []).map(
        ({ state }) => state !== undefined && state !== 'next',
      );
      return { projectId, name, people: members, stages: started, work };
    }),
  );
  // Записи примера — события, как если бы их оставили действия.
  const events = [...people.companies, ...made.projects].flatMap((object) =>
    object.pullEvents().map((event) => ({
      ...event,
      eventId: crypto.randomUUID(),
      aggregateId: object.uuid,
    })),
  );
  return {
    companies: people.companies,
    people: people.people,
    projects: made.projects,
    works,
    events,
  };
}
