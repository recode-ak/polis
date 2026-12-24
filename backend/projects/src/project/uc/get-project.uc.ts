import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  Company,
  GetProjectUcDef,
  type ProjectAr,
  ProjectErrors,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';

type Input = ParsedInputOf<typeof GetProjectUcDef>;
type Loaded = { readonly project: ProjectAr };
type Fetched = {
  readonly polisName: string;
  readonly company: Company;
  readonly names: PeopleNames;
};

export class GetProjectUc extends UseCaseFromDef<
  typeof GetProjectUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(GetProjectUcDef, deps, module);
  }

  protected async load({ projectId }: Input) {
    const project = await this.resolve.projectRepo.findById(projectId);
    return project
      ? ok({ project })
      : ProjectErrors.NOT_FOUND.err({ projectId });
  }

  protected override async fetch(
    _input: Input,
    { project }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const { polisId } = project;
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    if (!polis.ok) return polis;
    const userIds = [...project.peopleIds()];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    return ok({
      polisName: polis.value.name,
      company: new Company(polis.value),
      names: named.value.names,
    });
  }

  protected async execute(
    _input: Input,
    { project, polisName, company, names }: Loaded & Fetched,
  ) {
    const { polisId, managerId, closed, repos, stages, dropped, ...details } =
      project.details();
    const signed = <T extends { readonly by: string }>(record?: T) =>
      record && { ...record, by: names.person(record.by) };
    return ok({
      ...details,
      polis: { polisId, name: polisName },
      manager: names.person(managerId),
      managerLeft: !company.hasMember(managerId),
      closed: signed(closed),
      repos: repos.map((repo) => ({ ...repo, by: names.person(repo.by) })),
      stages: stages.map((stage) => ({
        ...stage,
        started: signed(stage.started),
        returned: signed(stage.returned),
        submission: signed(stage.submission),
        acceptance: signed(stage.acceptance),
      })),
      dropped: dropped.map((stage) => ({
        ...stage,
        started: signed(stage.started),
        returned: signed(stage.returned),
        by: names.person(stage.by),
      })),
    });
  }
}
