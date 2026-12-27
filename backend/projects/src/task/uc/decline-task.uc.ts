import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  DeclineTaskUcDef,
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
import { type AssigneeAccess, assigneeAccess } from '../task-access';

type Input = ParsedInputOf<typeof DeclineTaskUcDef>;

export class DeclineTaskUc extends UseCaseFromDef<
  typeof DeclineTaskUcDef,
  ProjectsDeps,
  AssigneeAccess
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(DeclineTaskUcDef, deps, module);
  }

  protected async load(
    { taskId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    return assigneeAccess(
      this.resolve.taskRepo,
      taskId,
      trace,
      // biome-ignore lint/plugin: API-07 — кто в полисе, нужно праву
      (input) => this.call(GetPolisUcDef, input, caller, trace),
      // biome-ignore lint/plugin: API-07 — здесь ли участник, нужно праву
      (input) => this.call(GetParticipantsUcDef, input, caller, trace),
    );
  }

  protected async execute(
    { reason }: Input,
    { task, sender }: AssigneeAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const res = task.decline(reason, by, this.now(), sender.ownerApp);
    if (!res.ok) return res;
    uow.register(task, this.resolve.taskRepo);
    return ok({});
  }
}
