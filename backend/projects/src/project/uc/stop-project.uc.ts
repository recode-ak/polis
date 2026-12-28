import { ClosePolisUcDef, GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  type ProjectsModuleDef,
  StopProjectUcDef,
} from '@polis/domain/projects';
import type { Caller, Identified } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { authorAlone, checkGoalAlone, isAlone } from '../goal-alone';
import { type ProjectAccess, projectAccess } from '../project-access';
import { closeOwnPolis, type Within, withinOf } from '../project-closing';

type Input = ParsedInputOf<typeof StopProjectUcDef>;

export class StopProjectUc extends UseCaseFromDef<
  typeof StopProjectUcDef,
  ProjectsDeps,
  ProjectAccess,
  Identified,
  Within
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(StopProjectUcDef, deps, module);
  }

  protected async load(
    { projectId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    return projectAccess(this.resolve.projectRepo, projectId, trace, (input) =>
      // biome-ignore lint/plugin: API-07 — кто организатор управляющего полиса, нужно праву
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

  protected override async fetch({ happened }: Input, access: ProjectAccess) {
    return withinOf(this.resolve, access, happened);
  }

  protected async execute(
    { reason, happened }: Input,
    { project, sender }: ProjectAccess & Within,
    uow: UnitOfWork,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const by = authorAlone({ sender }, caller) ?? this.subject(caller).uuid;
    const res = project.stop(reason, by, this.now(), happened, sender.ownerApp);
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return closeOwnPolis(project, (input) =>
      this.call(ClosePolisUcDef, input, caller, trace),
    );
  }
}
