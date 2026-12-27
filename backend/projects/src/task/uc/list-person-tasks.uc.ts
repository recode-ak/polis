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

type Input = ParsedInputOf<typeof ListPersonTasksUcDef>;
type Loaded = { readonly tasks: readonly TaskAr[] };
type Fetched = {
  readonly polises: OutputOf<typeof ListPolisesUcDef>;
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

  protected async load({ personId }: Input) {
    const tasks = await this.resolve.taskRepo.findOpenByAssignee(personId);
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
    const userIds = tasks.map(({ authorId }) => authorId);
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    return ok({ polises: polises.value, names: named.value.names });
  }

  protected async execute(
    _input: Input,
    { tasks, polises, names }: Loaded & Fetched,
  ) {
    return ok(
      tasks.flatMap((task) => {
        const { taskId, polisId, text, due, authorId, state, since } =
          task.details();
        return polises
          .filter((polis) => polis.polisId === polisId)
          .map(({ name }) => ({
            taskId,
            polis: { polisId, name },
            text,
            due,
            author: names.person(authorId),
            state,
            since,
          }));
      }),
    );
  }
}
