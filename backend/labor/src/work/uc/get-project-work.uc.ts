import { GetLiveWorkUcDef } from '@polis/domain/artifacts/contract';
import {
  GetProjectWorkUcDef,
  goalsInside,
  type LaborModuleDef,
  type Period,
  ProjectStages,
  ProjectWork,
  type WorkAr,
} from '@polis/domain/labor';
import {
  GetProjectUcDef,
  ListDealsUcDef,
} from '@polis/domain/projects/contract';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, type OutputOf, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { LaborDeps } from '../../labor.module';

type Input = ParsedInputOf<typeof GetProjectWorkUcDef>;
type Found = {
  readonly summary: ReturnType<ProjectWork['summary']>;
  readonly last: WorkAr | undefined;
};
type Fetched = Found & {
  readonly stages: ProjectStages;
  readonly live: OutputOf<typeof GetLiveWorkUcDef>;
  readonly names: PeopleNames;
};

export class GetProjectWorkUc extends UseCaseFromDef<
  typeof GetProjectWorkUcDef,
  LaborDeps,
  object,
  Identified,
  Fetched
> {
  constructor(deps: LaborDeps, module: typeof LaborModuleDef) {
    super(GetProjectWorkUcDef, deps, module);
  }

  /** Чьи записи нужны, говорит дерево целей: оно у «Проектов». */
  protected async load() {
    return ok({});
  }

  protected override async fetch(
    { projectId, nested, ...period }: Input,
    _loaded: object,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const asked = { projectId };
    const project = await this.call(GetProjectUcDef, asked, caller, trace);
    if (!project.ok) return project;
    const projectIds = [projectId];
    if (nested) {
      const { polisId } = project.value.polis;
      const res = await this.call(ListDealsUcDef, { polisId }, caller, trace);
      if (!res.ok) return res;
      projectIds.push(...goalsInside(projectId, res.value));
    }
    const { summary, last } = await this.found(projectIds, period);
    const ours = { projectIds };
    const live = await this.call(GetLiveWorkUcDef, ours, caller, trace);
    if (!live.ok) return live;
    const userIds = [...summary.people];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    return ok({
      ...{ summary, last },
      stages: new ProjectStages(project.value),
      live: live.value,
      names: named.value.names,
    });
  }

  private async found(
    projectIds: readonly string[],
    period: Period,
  ): Promise<Found> {
    const { workRepo } = this.resolve;
    const works = await workRepo.findTouching(projectIds, period);
    const people = [...new Set(works.map(({ personId }) => personId))];
    const elsewhere = await workRepo.findElsewhere(projectIds, people, period);
    return {
      summary: new ProjectWork(works, elsewhere, period).summary(),
      last: await workRepo.findLast(projectIds),
    };
  }

  protected async execute(
    { nested }: Input,
    { summary, last, stages, live, names }: Fetched,
  ) {
    return ok({
      ...summary,
      topics: summary.topics.map(({ works, ...topic }) => ({
        ...topic,
        works: works.map(({ projectId, stage, ...work }) => ({
          ...work,
          ...(nested && { projectId }),
          stage: stages.named(stage),
        })),
      })),
      people: summary.people.map((personId) => names.person(personId)),
      running: ProjectWork.isRunning(last, live, this.now()),
      movedAt: ProjectWork.movedAt(last, live),
      waiting: live.waiting,
    });
  }
}
