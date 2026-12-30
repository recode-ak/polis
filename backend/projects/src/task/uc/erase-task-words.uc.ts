import {
  EraseTaskWordsUcDef,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { type DoneTask, doneTask } from '../done-task';

type Input = ParsedInputOf<typeof EraseTaskWordsUcDef>;

export class EraseTaskWordsUc extends UseCaseFromDef<
  typeof EraseTaskWordsUcDef,
  ProjectsDeps,
  DoneTask
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(EraseTaskWordsUcDef, deps, module);
  }

  protected async load({ taskId }: Input, _: unknown, trace: Trace) {
    return doneTask(this.resolve.taskRepo, taskId, trace);
  }

  protected async execute(_input: Input, { task }: DoneTask, uow: UnitOfWork) {
    const res = task.eraseWords(this.now());
    if (!res.ok) return res;
    uow.register(task, this.resolve.taskRepo);
    return ok({});
  }
}
