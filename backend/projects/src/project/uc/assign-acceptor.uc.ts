import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  type Acceptors,
  AssignAcceptorUcDef,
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
  acceptorsOf,
  type ProjectAccess,
  projectAccess,
} from '../project-access';

type Input = ParsedInputOf<typeof AssignAcceptorUcDef>;

/** Контекст правила `acceptorIsHere`. */
type Fetched = {
  readonly acceptorId: string | null;
  readonly acceptors: Acceptors;
};

export class AssignAcceptorUc extends UseCaseFromDef<
  typeof AssignAcceptorUcDef,
  ProjectsDeps,
  ProjectAccess,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(AssignAcceptorUcDef, deps, module);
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

  protected override async fetch(
    { acceptorId }: Input,
    { company, polisId }: ProjectAccess,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const res = await acceptorsOf(company, polisId, acceptorId, (input) =>
      this.call(GetParticipantsUcDef, input, caller, trace),
    );
    return res.ok ? ok({ acceptorId, acceptors: res.value }) : res;
  }

  protected async execute(
    { projectId: _, ...input }: Input,
    { project, sender }: ProjectAccess & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const res = project.assignAcceptor(input, by, this.now(), sender.ownerApp);
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
