import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  type ProjectsModuleDef,
  SubmitGoalUcDef,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import {
  type ProjectAccess,
  personAuthor,
  projectAccess,
} from '../project-access';
import { type InsideGoal, insideGoal } from '../project-closing';

type Input = ParsedInputOf<typeof SubmitGoalUcDef>;

export class SubmitGoalUc extends UseCaseFromDef<
  typeof SubmitGoalUcDef,
  ProjectsDeps,
  ProjectAccess,
  Identified,
  InsideGoal
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(SubmitGoalUcDef, deps, module);
  }

  protected async load(
    { projectId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    return projectAccess(this.resolve.projectRepo, projectId, trace, (input) =>
      // biome-ignore lint/plugin: API-07 — кто организатор полиса и члены ли руководители этой и внешних, нужно праву
      this.call(GetPolisUcDef, input, caller, trace),
    );
  }

  protected override async fetch(_: Input, access: ProjectAccess) {
    return insideGoal(this.resolve, access);
  }

  protected async execute(
    { projectId: _, ...said }: Input,
    { project, sender }: ProjectAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = personAuthor(sender, this.subject(caller).uuid);
    const res = project.submitGoal(said, by, this.now(), sender.ownerApp);
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
