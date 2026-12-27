import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  Company,
  ListTasksUcDef,
  PolisPeople,
  type ProjectsModuleDef,
  type TaskAr,
} from '@polis/domain/projects';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { goalsOf, type TaskGoals, taskDetails } from '../task-view';

type Input = ParsedInputOf<typeof ListTasksUcDef>;
type Loaded = { readonly tasks: readonly TaskAr[] };
type Fetched = {
  readonly polisName: string;
  readonly goals: TaskGoals;
  readonly people: PolisPeople;
  readonly names: PeopleNames;
};

export class ListTasksUc extends UseCaseFromDef<
  typeof ListTasksUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ListTasksUcDef, deps, module);
  }

  protected async load({ polisId, goalId }: Input) {
    const all = await this.resolve.taskRepo.findByPolis(polisId);
    const tasks =
      goalId === undefined ? all : all.filter((task) => task.goalId === goalId);
    return ok({ tasks });
  }

  protected override async fetch(
    { polisId }: Input,
    { tasks }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    if (!polis.ok) return polis;
    const input = { polisId };
    const here = await this.call(GetParticipantsUcDef, input, caller, trace);
    if (!here.ok) return here;
    const userIds = tasks.flatMap((task) => task.peopleIds());
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    const company = new Company(polis.value);
    return ok({
      polisName: polis.value.name,
      goals: await goalsOf(this.resolve.projectRepo, tasks),
      people: new PolisPeople(company, here.value.participants),
      names: named.value.names,
    });
  }

  protected async execute(
    _input: Input,
    { tasks, polisName, goals, names, people }: Loaded & Fetched,
  ) {
    return ok(
      tasks.map((task) => taskDetails(task, polisName, goals, names, people)),
    );
  }
}
