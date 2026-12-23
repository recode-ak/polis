import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  Company,
  type ProjectAr,
  ProjectErrors,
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

type Input = ParsedInputOf<typeof SubmitStageUcDef>;

/** Контекст права `canManage`. */
type Loaded = { readonly project: ProjectAr; readonly company: Company };

export class SubmitStageUc extends UseCaseFromDef<
  typeof SubmitStageUcDef,
  ProjectsDeps,
  Loaded
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(SubmitStageUcDef, deps, module);
  }

  protected async load(
    { projectId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const project = await this.resolve.projectRepo.findById(projectId);
    if (!project) return ProjectErrors.NOT_FOUND.err({ projectId });
    const { polisId } = project;
    // biome-ignore lint/plugin: API-07 — кто руководит компанией и член ли ведущий, нужно праву
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    return polis.ok
      ? ok({ project, company: new Company(polis.value) })
      : polis;
  }

  protected async execute(
    { stage, ready, where }: Input,
    { project }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const submitted = project.submitStage(
      { stage, ready, where },
      by,
      this.now(),
    );
    if (!submitted.ok) return submitted;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
