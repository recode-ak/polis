import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  ProjectAr,
  type ProjectsModuleDef,
  TurnIntoGoalUcDef,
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

type Input = ParsedInputOf<typeof TurnIntoGoalUcDef>;

/** Контекст правил: стала ли уже целью, кто поведёт и свободно ли имя. */
type Fetched = {
  readonly grown: ProjectAr | undefined;
  readonly managerId: string;
  readonly name: string;
  /** Дело верхнее: сверяют с верхними. */
  readonly outerId: undefined;
  readonly others: readonly ProjectAr[];
};

export class TurnIntoGoalUc extends UseCaseFromDef<
  typeof TurnIntoGoalUcDef,
  ProjectsDeps,
  TaskAccess,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(TurnIntoGoalUcDef, deps, module);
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
      // biome-ignore lint/plugin: API-07 — кто организатор полиса, нужно праву
      (input) => this.call(GetPolisUcDef, input, caller, trace),
    );
  }

  protected override async fetch(
    { managerId, name }: Input,
    { task }: TaskAccess,
  ) {
    const { projectRepo } = this.resolve;
    const { becameId, polisId } = task;
    // По id, а не среди дел полиса: цель могли передать другому.
    const grown = becameId ? await projectRepo.findById(becameId) : undefined;
    const others = await projectRepo.findByPolis(polisId);
    return ok({
      ...{ grown, managerId, name: name ?? task.text },
      ...{ outerId: undefined, others },
    });
  }

  /**
   * Две записи по очереди: задача, потом цель. Наоборот нельзя — оборвись оно
   * между ними, повтор завёл бы вторую цель. А так задача помнит id, и повтор
   * заводит цель с ним же, задачу не трогая.
   */
  protected async execute(
    { taskId, result, due }: Input,
    { task, sender, managerId, name }: TaskAccess & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const at = this.now();
    const projectId = task.becameId ?? crypto.randomUUID();
    if (task.isOpen) {
      const became = task.become(projectId, by, at, sender.ownerApp);
      if (!became.ok) return became;
      uow.register(task, this.resolve.taskRepo);
    }
    const term = due === undefined ? task.due : (due ?? undefined);
    const goal = ProjectAr.create(
      {
        ...{ uuid: projectId, polisId: task.polisId, name, result, managerId },
        due: term,
        current: true,
        fromTask: { taskId, text: task.text },
      },
      by,
      at,
    );
    if (!goal.ok) return goal;
    uow.register(goal.value, this.resolve.projectRepo);
    return ok({ projectId });
  }
}
