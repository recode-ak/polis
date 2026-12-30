import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  GoalTree,
  ListNestedGoalsUcDef,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import {
  type NestedGoals,
  type NestedView,
  nestedRows,
  nestedView,
} from '../nested-view';
import { placedAround } from '../project-access';
import { byAge } from '../project-view';

type Input = ParsedInputOf<typeof ListNestedGoalsUcDef>;
type Fetched = { readonly view: NestedView };

export class ListNestedGoalsUc extends UseCaseFromDef<
  typeof ListNestedGoalsUcDef,
  ProjectsDeps,
  NestedGoals,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ListNestedGoalsUcDef, deps, module);
  }

  protected async load({ goalId, polisId = '' }: Input) {
    const { projectRepo } = this.resolve;
    if (goalId) {
      const around = await placedAround(projectRepo, goalId);
      if (!around.ok) return around;
      const { project, tree } = around.value;
      return ok({ polisId: project.polisId, goals: tree.inside(goalId), tree });
    }
    const placed = await projectRepo.findByPolis(polisId);
    const goals = placed.filter((goal) => goal.goalId).toSorted(byAge);
    return ok({ polisId, goals, tree: new GoalTree(placed) });
  }

  protected override async fetch(
    _: Input,
    asked: NestedGoals,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    return nestedView(
      asked,
      this.resolve.records,
      (input) => this.call(GetPolisUcDef, input, caller, trace),
      (input) => this.call(GetParticipantsUcDef, input, caller, trace),
      (input) => this.call(GetUsersByIdsUcDef, input, caller, trace),
    );
  }

  protected async execute(_: Input, { goals, view }: NestedGoals & Fetched) {
    return ok(nestedRows(goals, view));
  }
}
