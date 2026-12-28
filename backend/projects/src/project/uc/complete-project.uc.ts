import {
  ClosePolisUcDef,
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
import { authorAlone, checkGoalAlone, isAlone } from '../goal-alone';
import { type AcceptanceAccess, acceptanceAccess } from '../project-access';
import { closeOwnPolis, type Within, withinOf } from '../project-closing';

type Input = ParsedInputOf<typeof CompleteProjectUcDef>;

/** И контекст правила `onlyAccepted`. */
type Fetched = Within & { readonly byPerson: boolean };

export class CompleteProjectUc extends UseCaseFromDef<
  typeof CompleteProjectUcDef,
  ProjectsDeps,
  AcceptanceAccess,
  Identified,
  Fetched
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
      trace,
      // biome-ignore lint/plugin: API-07 — кто организатор управляющего полиса, нужно праву
      (input) => this.call(GetPolisUcDef, input, caller, trace),
      // biome-ignore lint/plugin: API-07 — здесь ли ещё принимающий, нужно праву
      (input) => this.call(GetParticipantsUcDef, input, caller, trace),
    );
  }

  /** Без человека — только хозяин и только цель; человека проверяет право. */
  protected override checkPolicy(
    access: AcceptanceAccess,
    caller: Caller<Identified>,
  ) {
    const { sender, project } = access;
    return isAlone(caller)
      ? checkGoalAlone({ sender, ownPolisId: project.ownPolisId })
      : super.checkPolicy(access, caller);
  }

  protected override async fetch(
    { happened }: Input,
    access: AcceptanceAccess,
    caller: Caller<Identified>,
  ) {
    const within = await withinOf(this.resolve, access, happened);
    return ok({ ...within.value, byPerson: !isAlone(caller) });
  }

  protected async execute(
    { words, happened }: Input,
    { project, tree, sender }: AcceptanceAccess & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const by = authorAlone({ sender }, caller) ?? this.subject(caller).uuid;
    const res = project.complete(
      by,
      this.now(),
      words,
      happened,
      sender.ownerApp,
      tree.hasFinished(project.uuid),
    );
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return closeOwnPolis(project, (input) =>
      this.call(ClosePolisUcDef, input, caller, trace),
    );
  }
}
