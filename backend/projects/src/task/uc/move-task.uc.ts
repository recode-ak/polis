import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  MoveTaskUcDef,
  type ProjectAr,
  ProjectErrors,
  type ProjectsModuleDef,
  type TaskGoal,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { type TaskAccess, taskAccess } from '../task-access';
import { goalsOf } from '../task-view';

type Input = ParsedInputOf<typeof MoveTaskUcDef>;

/** Контекст правил цели и слова для записи: куда и откуда. */
type Fetched = {
  readonly polisId: string;
  /** Правилам; у закрытой задачи нет: повтор должен услышать о ней самой. */
  readonly goal: ProjectAr | undefined;
  readonly to: TaskGoal | null;
  readonly was: TaskGoal | null;
};

export class MoveTaskUc extends UseCaseFromDef<
  typeof MoveTaskUcDef,
  ProjectsDeps,
  TaskAccess,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(MoveTaskUcDef, deps, module);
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

  protected override async fetch({ goalId }: Input, { task }: TaskAccess) {
    const { projectRepo } = this.resolve;
    const goal =
      goalId === null ? undefined : await projectRepo.findById(goalId);
    if (goalId !== null && !goal) {
      return ProjectErrors.NOT_FOUND.err({ projectId: goalId });
    }
    const { polisId } = task;
    const goals = await goalsOf(projectRepo, [task]);
    return ok({
      polisId,
      goal: task.isOpen ? goal : undefined,
      to: goal ? { projectId: goal.uuid, name: goal.name } : null,
      was: goals.get(task.goalId ?? '') ?? null,
    });
  }

  protected async execute(
    _input: Input,
    { task, to, was }: TaskAccess & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const res = task.move({ goal: to, was }, by, this.now());
    if (!res.ok) return res;
    uow.register(task, this.resolve.taskRepo);
    return ok({});
  }
}
