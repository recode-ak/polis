import { ClosePolisUcDef, GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  CancelProjectUcDef,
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
import {
  type ProjectAccess,
  personAuthor,
  projectAccess,
} from '../project-access';
import {
  closeOwnPolis,
  type StopsWithin,
  stopWithin,
  withinOf,
} from '../project-closing';

type Input = ParsedInputOf<typeof CancelProjectUcDef>;

export class CancelProjectUc extends UseCaseFromDef<
  typeof CancelProjectUcDef,
  ProjectsDeps,
  ProjectAccess,
  Identified,
  StopsWithin
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(CancelProjectUcDef, deps, module);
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

  protected override async fetch({ happened }: Input, access: ProjectAccess) {
    const within = await withinOf(this.resolve, access, happened);
    return ok({ ...within.value, stopsInner: true as const });
  }

  protected async execute(
    { reason, happened }: Input,
    { project, sender, within }: ProjectAccess & StopsWithin,
    uow: UnitOfWork,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const by = personAuthor(sender, this.subject(caller).uuid);
    const res = project.cancel(
      reason,
      by,
      this.now(),
      happened,
      sender.ownerApp,
    );
    if (!res.ok) return res;
    const stopped = stopWithin(project, within, by, this.resolve, uow);
    if (!stopped.ok) return stopped;
    return closeOwnPolis(project, (input) =>
      this.call(ClosePolisUcDef, input, caller, trace),
    );
  }
}
