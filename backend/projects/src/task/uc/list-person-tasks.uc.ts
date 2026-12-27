import { ListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  ListPersonTasksUcDef,
  type ProjectsModuleDef,
  type TaskAr,
} from '@polis/domain/projects';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, type OutputOf, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { goalsOf, type TaskGoals, taskSummary } from '../task-view';

type Input = ParsedInputOf<typeof ListPersonTasksUcDef>;
type Loaded = { readonly tasks: readonly TaskAr[] };
type Fetched = {
  readonly polises: OutputOf<typeof ListPolisesUcDef>;
  readonly goals: TaskGoals;
  readonly names: PeopleNames;
};

export class ListPersonTasksUc extends UseCaseFromDef<
  typeof ListPersonTasksUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ListPersonTasksUcDef, deps, module);
  }

  protected async load({ personId, app }: Input) {
    const all = await this.resolve.taskRepo.findOpenByPerson(personId);
    const tasks =
      app === undefined ? all : all.filter((task) => task.app?.name === app);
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
    const userIds = tasks.flatMap(({ authorId }) => authorId ?? []);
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
          .map(({ name }) => taskSummary(task, name, goals, names)),
      ),
    );
  }
}
