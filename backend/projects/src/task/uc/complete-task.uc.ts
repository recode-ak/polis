import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  CompleteTaskUcDef,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import { personAuthor } from '../../project/project-access';
import type { ProjectsDeps } from '../../projects.module';
import { type AssigneeAccess, assigneeAccess } from '../task-access';

type Input = ParsedInputOf<typeof CompleteTaskUcDef>;

/** Кто закрывает — правилу: агент действует за него. */
type CompleteAccess = AssigneeAccess & {
  readonly by: string | undefined;
};

export class CompleteTaskUc extends UseCaseFromDef<
  typeof CompleteTaskUcDef,
  ProjectsDeps,
  CompleteAccess
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(CompleteTaskUcDef, deps, module);
  }

  protected async load(
    { taskId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const access = await assigneeAccess(
      this.resolve.taskRepo,
      taskId,
      trace,
      // biome-ignore lint/plugin: API-07 — кто в полисе, нужно праву
      (input) => this.call(GetPolisUcDef, input, caller, trace),
      // biome-ignore lint/plugin: API-07 — здесь ли участник, нужно праву
      (input) => this.call(GetParticipantsUcDef, input, caller, trace),
    );
    if (!access.ok) return access;
    return ok({ ...access.value, by: caller.subject()?.uuid });
  }

  protected async execute(
    { words }: Input,
    { task, sender }: CompleteAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = personAuthor(sender, this.subject(caller).uuid);
    const res = task.complete(by, this.now(), sender.ownerApp, words);
    if (!res.ok) return res;
    uow.register(task, this.resolve.taskRepo);
    return ok({});
  }
}
