import {
  ListDealTasksUcDef,
  type ProjectsModuleDef,
  type TaskAr,
} from '@polis/domain/projects';
import { type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';

type Input = ParsedInputOf<typeof ListDealTasksUcDef>;
type Loaded = { readonly tasks: readonly TaskAr[] };

export class ListDealTasksUc extends UseCaseFromDef<
  typeof ListDealTasksUcDef,
  ProjectsDeps,
  Loaded,
  Identified
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ListDealTasksUcDef, deps, module);
  }

  /** Повтора не бывает: у задачи либо цель, либо «Текущие». */
  protected async load({ goalIds = [], polisIds = [] }: Input) {
    const { taskRepo } = this.resolve;
    const ofGoals = await taskRepo.findByGoals(new Set(goalIds));
    const inPolises = await taskRepo.findByPolises(new Set(polisIds));
    const current = inPolises.filter(({ goalId }) => goalId === undefined);
    return ok({ tasks: [...ofGoals, ...current] });
  }

  protected async execute(_input: Input, { tasks }: Loaded) {
    return ok(
      tasks.map((task) => {
        const { taskId, text, polisId, goalId, state, ...rest } =
          task.details();
        const { assignee, since, happened, closed } = rest;
        return {
          ...{ taskId, text, polisId, state },
          ...(goalId && { goalId }),
          ...(task.isOfAgent && { agent: true as const }),
          ...(assignee && { assigneeId: assignee.personId }),
          since: { at: since, ...(happened && { happened }) },
          ...(closed && {
            closed: {
              at: closed.at,
              ...(closed.by && { by: closed.by }),
              ...(closed.happened && { happened: closed.happened }),
            },
          }),
        };
      }),
    );
  }
}
