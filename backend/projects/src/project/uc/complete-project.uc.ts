import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  CompleteProjectUcDef,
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
import { type AcceptanceAccess, acceptanceAccess } from '../project-access';

type Input = ParsedInputOf<typeof CompleteProjectUcDef>;

export class CompleteProjectUc extends UseCaseFromDef<
  typeof CompleteProjectUcDef,
  ProjectsDeps,
  AcceptanceAccess
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(CompleteProjectUcDef, deps, module);
  }

  protected async load(
    { projectId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    return acceptanceAccess(
      this.resolve.projectRepo,
      projectId,
      // biome-ignore lint/plugin: API-07 — кто организатор управляющего полиса, нужно праву
      (input) => this.call(GetPolisUcDef, input, caller, trace),
      // biome-ignore lint/plugin: API-07 — здесь ли ещё принимающий, нужно праву
      (input) => this.call(GetParticipantsUcDef, input, caller, trace),
    );
  }

  protected async execute(
    { words }: Input,
    { project }: AcceptanceAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const res = project.complete(by, this.now(), words);
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
