import {
  GetParticipantsUcDef,
  GetPolisUcDef,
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
import { type Caller, err, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { goalsOf, type TaskGoals, taskDetails } from '../task-view';

type Input = ParsedInputOf<typeof ListAuthoredTasksUcDef>;
type Loaded = { readonly tasks: readonly TaskAr[] };
/** Полис задачи: имя сейчас и кто в нём. */
type Place = { readonly name: string; readonly people: PolisPeople };
type Fetched = {
  readonly places: ReadonlyMap<string, Place>;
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
    return ok({ tasks });
  }

  protected override async fetch(
    _input: Input,
    { tasks }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const places = new Map<string, Place>();
    for (const polisId of new Set(tasks.map(({ polisId }) => polisId))) {
      const place = await this.placeOf(polisId, caller, trace);
      if (place.ok) {
        places.set(polisId, place.value);
        continue;
      }
      // Полиса нет — нет строки; сосед не ответил — нет и списка.
      const { error } = place;
      if (error.code !== 'POLIS_NOT_FOUND') return err(error);
    }
    const userIds = tasks.flatMap((task) => task.peopleIds());
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    const goals = await goalsOf(this.resolve.projectRepo, tasks);
    return ok({ places, goals, names: named.value.names });
  }

  private async placeOf(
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
    const people = new PolisPeople(company, here.value.participants);
    return ok({ name: polis.value.name, people });
  }

  protected async execute(
    _input: Input,
    { tasks, places, goals, names }: Loaded & Fetched,
  ) {
    return ok(
      tasks.flatMap((task) => {
        const place = places.get(task.polisId);
        return place
          ? [taskDetails(task, place.name, goals, names, place.people)]
          : [];
      }),
    );
  }
}
