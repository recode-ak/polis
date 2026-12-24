import { GetLiveWorkUcDef } from '@polis/domain/artifacts/contract';
import {
  GetProjectWorkUcDef,
  type LaborModuleDef,
  ProjectStages,
  ProjectWork,
  type WorkAr,
} from '@polis/domain/labor';
import { GetProjectUcDef } from '@polis/domain/projects/contract';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, type OutputOf, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { LaborDeps } from '../../labor.module';

type Input = ParsedInputOf<typeof GetProjectWorkUcDef>;
type Loaded = {
  readonly summary: ReturnType<ProjectWork['summary']>;
  readonly last: WorkAr | undefined;
};
type Fetched = {
  readonly stages: ProjectStages;
  readonly live: OutputOf<typeof GetLiveWorkUcDef>;
  readonly names: PeopleNames;
};

export class GetProjectWorkUc extends UseCaseFromDef<
  typeof GetProjectWorkUcDef,
  LaborDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: LaborDeps, module: typeof LaborModuleDef) {
    super(GetProjectWorkUcDef, deps, module);
  }

  protected async load({ projectId, ...period }: Input) {
    const { workRepo } = this.resolve;
    const works = await workRepo.findTouching(projectId, period);
    const people = [...new Set(works.map(({ personId }) => personId))];
    const elsewhere = await workRepo.findElsewhere(projectId, people, period);
    return ok({
      summary: new ProjectWork(works, elsewhere, period).summary(),
      last: await workRepo.findLast(projectId),
    });
  }

  protected override async fetch(
    { projectId }: Input,
    { summary }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const asked = { projectId };
    const project = await this.call(GetProjectUcDef, asked, caller, trace);
    if (!project.ok) return project;
    const live = await this.call(GetLiveWorkUcDef, asked, caller, trace);
    if (!live.ok) return live;
    const userIds = [...summary.people];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    return ok({
      stages: new ProjectStages(project.value),
      live: live.value,
      names: named.value.names,
    });
  }

  protected async execute(
    _input: Input,
    { summary, last, stages, live, names }: Loaded & Fetched,
  ) {
    return ok({
      ...summary,
      topics: summary.topics.map(({ works, ...topic }) => ({
        ...topic,
        works: works.map((work) => ({
          ...work,
          stage: stages.named(work.stage),
        })),
      })),
      people: summary.people.map((personId) => names.person(personId)),
      running: ProjectWork.isRunning(last, live, this.now()),
      movedAt: ProjectWork.movedAt(last, live),
      waiting: live.waiting,
    });
  }
}
