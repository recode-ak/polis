import { ListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  ListAppTasksUcDef,
  type ProjectsModuleDef,
  type TaskAr,
} from '@polis/domain/projects';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, type OutputOf, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { goalsOf, type TaskGoals, taskDetails } from '../task-view';

type Input = ParsedInputOf<typeof ListAppTasksUcDef>;
type Loaded = { readonly tasks: readonly TaskAr[] };
type Fetched = {
  readonly polises: OutputOf<typeof ListPolisesUcDef>;
  readonly goals: TaskGoals;
  readonly names: PeopleNames;
};

export class ListAppTasksUc extends UseCaseFromDef<
  typeof ListAppTasksUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ListAppTasksUcDef, deps, module);
  }

  protected async load({ app, kind }: Input) {
    const tasks = await this.resolve.taskRepo.findOpenByApp(app, kind);
    return ok({ tasks });
  }

  protected override async fetch(
    _input: Input,
    { tasks }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const polises = await this.call(ListPolisesUcDef, {}, caller, trace);
    if (!polises.ok) return polises;
    const userIds = tasks.flatMap((task) => task.peopleIds());
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    const goals = await goalsOf(this.resolve.projectRepo, tasks);
    return ok({ polises: polises.value, goals, names: named.value.names });
  }

  protected async execute(
    _input: Input,
    { tasks, polises, goals, names }: Loaded & Fetched,
  ) {
    return ok(
      tasks.flatMap((task) =>
        polises
          .filter(({ polisId }) => polisId === task.polisId)
          .map(({ name }) => taskDetails(task, name, goals, names)),
      ),
    );
  }
}
