import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  ChangeTaskUcDef,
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

type Input = ParsedInputOf<typeof ChangeTaskUcDef>;

export class ChangeTaskUc extends UseCaseFromDef<
  typeof ChangeTaskUcDef,
  ProjectsDeps,
  TaskAccess
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ChangeTaskUcDef, deps, module);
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
    { text, due }: Input,
    { task, sender }: TaskAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const res = task.changeDetails(
      { text, due },
      personAuthor(sender, this.subject(caller).uuid),
      this.now(),
    );
    if (!res.ok) return res;
    uow.register(task, this.resolve.taskRepo);
    return ok({});
  }
}
