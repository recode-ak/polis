import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  type ProjectsModuleDef,
  StartStageUcDef,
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

type Input = ParsedInputOf<typeof StartStageUcDef>;

export class StartStageUc extends UseCaseFromDef<
  typeof StartStageUcDef,
  ProjectsDeps,
  ProjectAccess
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(StartStageUcDef, deps, module);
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
    { stage }: Input,
    { project }: ProjectAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const started = project.startStage(stage, by, this.now());
    if (!started.ok) return started;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
