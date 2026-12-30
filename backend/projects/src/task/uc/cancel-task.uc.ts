import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  CancelTaskUcDef,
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
import { type TaskAccess, taskAccess } from '../task-access';

type Input = ParsedInputOf<typeof CancelTaskUcDef>;

export class CancelTaskUc extends UseCaseFromDef<
  typeof CancelTaskUcDef,
  ProjectsDeps,
  TaskAccess
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(CancelTaskUcDef, deps, module);
  }

  protected async load(
    { taskId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    return taskAccess(
      this.resolve.taskRepo,
      taskId,
      trace,
      // biome-ignore lint/plugin: API-07 — кто организатор и в полисе ли автор, нужно праву
      (input) => this.call(GetPolisUcDef, input, caller, trace),
    );
  }

  protected async execute(
    { reason }: Input,
    { task, sender }: TaskAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = personAuthor(sender, this.subject(caller).uuid);
    const res = task.cancel(reason, by, this.now(), sender.ownerApp);
    if (!res.ok) return res;
    uow.register(task, this.resolve.taskRepo);
    return ok({});
  }
}
