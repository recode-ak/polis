import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  GoalTree,
  ListAwaitingGoalsUcDef,
  type ProjectAr,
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
import { byAge } from '../project-view';

/** Сдана или возвращена и не сдана снова; возврат остаётся и после сдачи. */
const isAwaiting = (goal: ProjectAr): boolean =>
  goal.isOpen &&
  (goal.step === 'submitted' ||
    (goal.step === 'started' && !!goal.nestedDetails()?.returned));

type Input = ParsedInputOf<typeof ListAwaitingGoalsUcDef>;
type Fetched = { readonly view: NestedView };

export class ListAwaitingGoalsUc extends UseCaseFromDef<
  typeof ListAwaitingGoalsUcDef,
  ProjectsDeps,
  NestedGoals,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ListAwaitingGoalsUcDef, deps, module);
  }

  protected async load({ polisId }: Input) {
    const placed = await this.resolve.projectRepo.findByPolis(polisId);
    const goals = placed.filter(isAwaiting).toSorted(byAge);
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
      (input) => this.call(GetPolisUcDef, input, caller, trace),
      (input) => this.call(GetParticipantsUcDef, input, caller, trace),
      (input) => this.call(GetUsersByIdsUcDef, input, caller, trace),
    );
  }

  protected async execute(_: Input, { goals, view }: NestedGoals & Fetched) {
    return ok(nestedRows(goals, view));
  }
}
