import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  AcceptGoalUcDef,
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
  type AcceptanceAccess,
  acceptanceAccess,
  personAuthor,
} from '../project-access';
import { type InsideGoal, insideGoal } from '../project-closing';

type Input = ParsedInputOf<typeof AcceptGoalUcDef>;

export class AcceptGoalUc extends UseCaseFromDef<
  typeof AcceptGoalUcDef,
  ProjectsDeps,
  AcceptanceAccess,
  Identified,
  InsideGoal
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(AcceptGoalUcDef, deps, module);
  }

  protected async load(
    { projectId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    return acceptanceAccess(
      this.resolve.projectRepo,
      projectId,
      trace,
      // biome-ignore lint/plugin: API-07 — кто в полисе организатор и член, нужно праву
      (input) => this.call(GetPolisUcDef, input, caller, trace),
      // biome-ignore lint/plugin: API-07 — здесь ли ещё принимающий, нужно праву
      (input) => this.call(GetParticipantsUcDef, input, caller, trace),
    );
  }

  protected override async fetch(_: Input, access: AcceptanceAccess) {
    return insideGoal(this.resolve, access);
  }

  protected async execute(
    { projectId: _, ...said }: Input,
    { project, tree, sender }: AcceptanceAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = personAuthor(sender, this.subject(caller).uuid);
    const res = project.acceptGoal(
      said,
      tree.decidersOf(project),
      by,
      this.now(),
      sender.ownerApp,
    );
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
