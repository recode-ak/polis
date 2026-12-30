import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  ListPolisesUcDef,
} from '@polis/domain/polis/contract';
import {
  Company,
  ListAuthoredTasksUcDef,
  PolisPeople,
  type ProjectsModuleDef,
  type TaskAr,
} from '@polis/domain/projects';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, err, type Identified, type OutputOf, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { goalsOf, type TaskGoals, taskDetails } from '../task-view';

type Input = ParsedInputOf<typeof ListAuthoredTasksUcDef>;
type Loaded = { readonly tasks: readonly TaskAr[] };
type Fetched = {
  readonly polises: OutputOf<typeof ListPolisesUcDef>;
  /** Кто в полисах, где есть открытые задачи; о закрытых не спрашивают. */
  readonly people: ReadonlyMap<string, PolisPeople>;
  readonly goals: TaskGoals;
  readonly names: PeopleNames;
};

export class ListAuthoredTasksUc extends UseCaseFromDef<
  typeof ListAuthoredTasksUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ListAuthoredTasksUcDef, deps, module);
  }

  protected async load({ personId }: Input) {
    const tasks = await this.resolve.taskRepo.findByAuthor(personId);
    // Задачу агента человек никому не поручал.
    return ok({ tasks: tasks.filter((task) => !task.isOfAgent) });
  }

  protected override async fetch(
    _input: Input,
    { tasks }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const polises = await this.call(ListPolisesUcDef, {}, caller, trace);
    if (!polises.ok) return polises;
    const people = new Map<string, PolisPeople>();
    const open = tasks.filter(({ isOpen }) => isOpen);
    for (const polisId of new Set(open.map(({ polisId }) => polisId))) {
      const here = await this.peopleOf(polisId, caller, trace);
      if (here.ok) {
        people.set(polisId, here.value);
        continue;
      }
      // Полиса нет — нет строки; сосед не ответил — нет и списка.
      const { error } = here;
      if (error.code !== 'POLIS_NOT_FOUND') return err(error);
    }
    const userIds = tasks.flatMap((task) => task.peopleIds());
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    const goals = await goalsOf(this.resolve.projectRepo, tasks);
    return ok({
      ...{ polises: polises.value, people, goals },
      names: named.value.names,
    });
  }

  private async peopleOf(
    polisId: string,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const input = { polisId };
    const polis = await this.call(GetPolisUcDef, input, caller, trace);
    if (!polis.ok) return polis;
    const here = await this.call(GetParticipantsUcDef, input, caller, trace);
    if (!here.ok) return here;
    const company = new Company(polis.value);
    return ok(new PolisPeople(company, here.value.participants));
  }

  protected async execute(
    _input: Input,
    { tasks, polises, people, goals, names }: Loaded & Fetched,
  ) {
    return ok(
      tasks.flatMap((task) =>
        polises
          .filter(({ polisId }) => polisId === task.polisId)
          .map(({ polisId, name }) =>
            taskDetails(task, name, goals, names, people.get(polisId)),
          ),
      ),
    );
  }
}
