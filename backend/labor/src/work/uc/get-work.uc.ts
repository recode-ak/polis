import {
  GetWorkUcDef,
  type LaborModuleDef,
  ProjectStages,
  type WorkAr,
  WorkErrors,
  WorkTime,
} from '@polis/domain/labor';
import { GetProjectUcDef } from '@polis/domain/projects/contract';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, type OutputOf, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { LaborDeps } from '../../labor.module';

type Input = ParsedInputOf<typeof GetWorkUcDef>;
type Loaded = {
  readonly work: WorkAr;
  /** Записи того же человека в других проектах в то же время. */
  readonly elsewhere: readonly WorkAr[];
};
type Fetched = {
  readonly project: OutputOf<typeof GetProjectUcDef>;
  readonly names: PeopleNames;
};

export class GetWorkUc extends UseCaseFromDef<
  typeof GetWorkUcDef,
  LaborDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: LaborDeps, module: typeof LaborModuleDef) {
    super(GetWorkUcDef, deps, module);
  }

  protected async load({ workId }: Input) {
    const { workRepo } = this.resolve;
    const work = await workRepo.findById(workId);
    if (!work) return WorkErrors.NOT_FOUND.err({ workId });
    const { projectId, personId, busy } = work;
    return ok({
      work,
      elsewhere: await workRepo.findElsewhere([projectId], [personId], busy),
    });
  }

  protected override async fetch(
    _input: Input,
    { work }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const { projectId, personId } = work;
    const asked = { projectId };
    const project = await this.call(GetProjectUcDef, asked, caller, trace);
    if (!project.ok) return project;
    const people = { userIds: [personId] };
    const res = await this.call(GetUsersByIdsUcDef, people, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    return ok({ project: project.value, names: named.value.names });
  }

  protected async execute(
    _input: Input,
    { work, elsewhere, project, names }: Loaded & Fetched,
  ) {
    const { projectId, personId, stage, ...details } = work.details();
    return ok({
      ...details,
      project: { projectId, name: project.name },
      person: names.person(personId),
      stage: new ProjectStages(project).named(stage),
      time: new WorkTime([work], elsewhere, {}).measure(),
    });
  }
}
