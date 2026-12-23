import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  AcceptStageUcDef,
  Company,
  type ProjectAr,
  ProjectErrors,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';

type Input = ParsedInputOf<typeof AcceptStageUcDef>;

/** Контекст права `canLead`. */
type Loaded = { readonly project: ProjectAr; readonly company: Company };

export class AcceptStageUc extends UseCaseFromDef<
  typeof AcceptStageUcDef,
  ProjectsDeps,
  Loaded
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(AcceptStageUcDef, deps, module);
  }

  protected async load(
    { projectId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const project = await this.resolve.projectRepo.findById(projectId);
    if (!project) return ProjectErrors.NOT_FOUND.err({ projectId });
    const { polisId } = project;
    // biome-ignore lint/plugin: API-07 — кто руководит компанией, нужно праву
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    return polis.ok
      ? ok({ project, company: new Company(polis.value) })
      : polis;
  }

  protected async execute(
    { stage, words }: Input,
    { project }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const accepted = project.acceptStage({ stage, words }, by, this.now());
    if (!accepted.ok) return accepted;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
