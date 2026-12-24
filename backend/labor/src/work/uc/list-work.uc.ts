import {
  type LaborModuleDef,
  ListWorkUcDef,
  ProjectStages,
  type WorkAr,
} from '@polis/domain/labor';
import { GetProjectUcDef } from '@polis/domain/projects/contract';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { LaborDeps } from '../../labor.module';

type Input = ParsedInputOf<typeof ListWorkUcDef>;
type Loaded = { readonly works: readonly ReturnType<WorkAr['summary']>[] };
type Fetched = {
  readonly names: PeopleNames;
  readonly stages: ProjectStages;
};

export class ListWorkUc extends UseCaseFromDef<
  typeof ListWorkUcDef,
  LaborDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: LaborDeps, module: typeof LaborModuleDef) {
    super(ListWorkUcDef, deps, module);
  }

  protected async load({ projectId, topic, ...period }: Input) {
    const found = await this.resolve.workRepo.findByProject(projectId, period);
    const works = found.filter(
      (work) => topic === undefined || work.isAbout(topic),
    );
    return ok({ works: works.map((work) => work.summary()) });
  }

  /** Проект — ради имён стадий и отказа: опечатка в номере — не «пусто». */
  protected override async fetch(
    { projectId }: Input,
    { works }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const asked = { projectId };
    const project = await this.call(GetProjectUcDef, asked, caller, trace);
    if (!project.ok) return project;
    const userIds = [...new Set(works.map(({ personId }) => personId))];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    return ok({
      names: named.value.names,
      stages: new ProjectStages(project.value),
    });
  }

  protected async execute(
    _input: Input,
    { works, names, stages }: Loaded & Fetched,
  ) {
    return ok(
      works.map(({ personId, stage, ...work }) => ({
        ...work,
        stage: stages.named(stage),
        person: names.person(personId),
      })),
    );
  }
}
