import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  type ProjectsModuleDef,
  SplitStageUcDef,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { type ProjectAccess, projectAccess } from '../project-access';

type Input = ParsedInputOf<typeof SplitStageUcDef>;

export class SplitStageUc extends UseCaseFromDef<
  typeof SplitStageUcDef,
  ProjectsDeps,
  ProjectAccess
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(SplitStageUcDef, deps, module);
  }

  protected async load(
    { projectId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    return projectAccess(this.resolve.projectRepo, projectId, trace, (input) =>
      // biome-ignore lint/plugin: API-07 — кто организатор управляющего полиса и член ли руководитель проекта, нужно праву
      this.call(GetPolisUcDef, input, caller, trace),
    );
  }

  protected async execute(
    { projectId: _, ...input }: Input,
    { project }: ProjectAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const res = project.splitStage(input, by, this.now());
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return ok({ stages: res.value });
  }
}
