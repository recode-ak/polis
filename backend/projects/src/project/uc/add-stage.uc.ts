import { GetPolisUcDef } from '@polis/domain/polis/contract';
import { AddStageUcDef, type ProjectsModuleDef } from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { type ProjectAccess, projectAccess } from '../project-access';

type Input = ParsedInputOf<typeof AddStageUcDef>;

/** Контекст правила `onePlan`. */
type Fetched = { readonly adds: 'stage' };

export class AddStageUc extends UseCaseFromDef<
  typeof AddStageUcDef,
  ProjectsDeps,
  ProjectAccess,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(AddStageUcDef, deps, module);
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

  protected override async fetch() {
    return ok({ adds: 'stage' as const });
  }

  protected async execute(
    { projectId: _, ...stage }: Input,
    { project }: ProjectAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const added = project.addStage(stage, by, this.now());
    if (!added.ok) return added;
    uow.register(project, this.resolve.projectRepo);
    return ok({ stage: added.value });
  }
}
