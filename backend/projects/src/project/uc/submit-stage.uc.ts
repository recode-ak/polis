import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  type ProjectsModuleDef,
  SubmitStageUcDef,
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

type Input = ParsedInputOf<typeof SubmitStageUcDef>;

export class SubmitStageUc extends UseCaseFromDef<
  typeof SubmitStageUcDef,
  ProjectsDeps,
  ProjectAccess
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(SubmitStageUcDef, deps, module);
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
    { stage, ready, where }: Input,
    { project, sender }: ProjectAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const submitted = project.submitStage(
      { stage, ready, where },
      by,
      this.now(),
      sender.ownerApp,
    );
    if (!submitted.ok) return submitted;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
