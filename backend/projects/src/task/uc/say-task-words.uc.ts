import {
  type ProjectsModuleDef,
  SayTaskWordsUcDef,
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

type Input = ParsedInputOf<typeof SayTaskWordsUcDef>;

export class SayTaskWordsUc extends UseCaseFromDef<
  typeof SayTaskWordsUcDef,
  ProjectsDeps,
  DoneTask
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(SayTaskWordsUcDef, deps, module);
  }

  protected async load({ taskId }: Input, _: unknown, trace: Trace) {
    return doneTask(this.resolve.taskRepo, taskId, trace);
  }

  protected async execute(
    { text }: Input,
    { task }: DoneTask,
    uow: UnitOfWork,
  ) {
    const res = task.sayWords(text, this.now());
    if (!res.ok) return res;
    uow.register(task, this.resolve.taskRepo);
    return ok({});
  }
}
