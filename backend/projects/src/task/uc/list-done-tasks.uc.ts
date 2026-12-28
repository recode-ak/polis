import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  ListDoneTasksUcDef,
  ProjectErrors,
  type ProjectsModuleDef,
  type TaskAr,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { goalsOf, type TaskGoals } from '../task-view';

type Input = ParsedInputOf<typeof ListDoneTasksUcDef>;
type Loaded = { readonly tasks: readonly TaskAr[]; readonly goals: TaskGoals };

export class ListDoneTasksUc extends UseCaseFromDef<
  typeof ListDoneTasksUcDef,
  ProjectsDeps,
  Loaded,
  Identified
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ListDoneTasksUcDef, deps, module);
  }

  /** Цель ищут по ней самой: закрытые задачи остались за прежним полисом. */
  protected async load({ polisId, goalId, personId, from, to }: Input) {
    const { taskRepo, projectRepo } = this.resolve;
    if (goalId && !(await projectRepo.findById(goalId))) {
      return ProjectErrors.NOT_FOUND.err({ projectId: goalId });
    }
    const all = personId
      ? await taskRepo.findClosedByAssignee(personId)
      : polisId
        ? await taskRepo.findByPolis(polisId)
        : await taskRepo.findByGoals(new Set(goalId ? [goalId] : []));
    const tasks = all.filter((task) => {
      const at = task.details().closed?.at ?? 0;
      return task.ensureDone().ok && at >= from && at < to;
    });
    return ok({ tasks, goals: await goalsOf(projectRepo, tasks) });
  }

  /** Полис — ради отказа: незнакомый — не «пусто». */
  protected override async fetch(
    { polisId }: Input,
    _loaded: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    if (!polisId) return ok({});
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    return polis.ok ? ok({}) : polis;
  }

  protected async execute(_input: Input, { tasks, goals }: Loaded) {
    return ok(
      tasks.flatMap((task) => {
        const { taskId, text, polisId, goalId, assignee, closed } =
          task.details();
        if (!closed?.by) return [];
        const { at, by, words, wordsErasedAt } = closed;
        const goal = goalId && goals.get(goalId);
        return [
          {
            ...{ taskId, text, polisId },
            ...(goal && { goal }),
            ...(assignee && { assigneeId: assignee.personId }),
            closed: {
              ...{ at, by },
              ...(words && { words }),
              ...(wordsErasedAt !== undefined && { wordsErasedAt }),
            },
          },
        ];
      }),
    );
  }
}
