import {
  GetProjectHistoryUcDef,
  type ProjectAr,
  ProjectErrors,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { GetPeopleUcDef } from '@polis/domain/users/contract';
import { PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';

type Input = ParsedInputOf<typeof GetProjectHistoryUcDef>;
type Loaded = { readonly project: ProjectAr };
type Fetched = { readonly names: PeopleNames };

export class GetProjectHistoryUc extends UseCaseFromDef<
  typeof GetProjectHistoryUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(GetProjectHistoryUcDef, deps, module);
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
    const personIds = [...project.peopleIds()];
    const res = await this.call(GetPeopleUcDef, { personIds }, caller, trace);
    return res.ok ? ok({ names: new PeopleNames(res.value) }) : res;
  }

  protected async execute(
    { since }: Input,
    { project, names }: Loaded & Fetched,
  ) {
    const records = project.history(since).map((record) => {
      const by = names.person(record.by);
      if (record.kind !== 'created') return { ...record, by };
      const { managerId, ...created } = record;
      return { ...created, by, manager: names.person(managerId) };
    });
    return ok({ records });
  }
}
