import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import { type ProjectsModuleDef, TakeTaskUcDef } from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { type AssigneeAccess, assigneeAccess } from '../task-access';

type Input = ParsedInputOf<typeof TakeTaskUcDef>;

export class TakeTaskUc extends UseCaseFromDef<
  typeof TakeTaskUcDef,
  ProjectsDeps,
  AssigneeAccess
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(TakeTaskUcDef, deps, module);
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
    _input: Input,
    { task }: AssigneeAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const res = task.take(this.subject(caller).uuid, this.now());
    if (!res.ok) return res;
    uow.register(task, this.resolve.taskRepo);
    return ok({});
  }
}
