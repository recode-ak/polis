import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  Company,
  ListProjectsUcDef,
  type ProjectAr,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { GetPeopleUcDef } from '@polis/domain/users/contract';
import { PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';

type Input = ParsedInputOf<typeof ListProjectsUcDef>;
type Loaded = {
  readonly projects: readonly ReturnType<ProjectAr['summary']>[];
};
type Fetched = { readonly company: Company; readonly names: PeopleNames };

export class ListProjectsUc extends UseCaseFromDef<
  typeof ListProjectsUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ListProjectsUcDef, deps, module);
  }

  protected async load({ polisId }: Input) {
    const projects = await this.resolve.projectRepo.findByPolis(polisId);
    return ok({ projects: projects.map((project) => project.summary()) });
  }

  protected override async fetch(
    { polisId }: Input,
    { projects }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    if (!polis.ok) return polis;
    const personIds = projects.flatMap(({ managerId, closed }) =>
      closed ? [managerId, closed.by] : [managerId],
    );
    const res = await this.call(GetPeopleUcDef, { personIds }, caller, trace);
    if (!res.ok) return res;
    return ok({
      company: new Company(polis.value),
      names: new PeopleNames(res.value),
    });
  }

  /** В хранилище записанный проект уходит в конец: порядок — по заведению. */
  protected async execute(
    _input: Input,
    { projects, company, names }: Loaded & Fetched,
  ) {
    return ok(
      projects
        .toSorted((a, b) => a.since - b.since)
        .map(({ since: _, managerId, closed, ...summary }) => ({
          ...summary,
          manager: names.person(managerId),
          managerLeft: !company.hasMember(managerId),
          closed: closed && { ...closed, by: names.person(closed.by) },
        })),
    );
  }
}
