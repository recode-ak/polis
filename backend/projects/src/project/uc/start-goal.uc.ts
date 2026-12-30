import { GetPolisUcDef } from '@polis/domain/polis/contract';
import { type ProjectsModuleDef, StartGoalUcDef } from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { authorAlone, checkGoalAlone, isAlone } from '../goal-alone';
import {
  type ProjectAccess,
  personAuthor,
  projectAccess,
} from '../project-access';

type Input = ParsedInputOf<typeof StartGoalUcDef>;

export class StartGoalUc extends UseCaseFromDef<
  typeof StartGoalUcDef,
  ProjectsDeps,
  ProjectAccess
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(StartGoalUcDef, deps, module);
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

  /** Без человека — только хозяин и только цель; человека проверяет право. */
  protected override checkPolicy(
    access: ProjectAccess,
    caller: Caller<Identified>,
  ) {
    const { sender, project } = access;
    return isAlone(caller)
      ? checkGoalAlone({ sender, ownPolisId: project.ownPolisId })
      : super.checkPolicy(access, caller);
  }

  protected async execute(
    _: Input,
    { project, sender }: ProjectAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by =
      authorAlone({ sender }, caller) ??
      personAuthor(sender, this.subject(caller).uuid);
    const res = project.startGoal(by, this.now());
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
