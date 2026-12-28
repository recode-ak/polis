import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  Company,
  GetTaskUcDef,
  PolisPeople,
  type ProjectsModuleDef,
  type TaskAr,
  TaskErrors,
} from '@polis/domain/projects';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { goalsOf, type TaskGoals, taskDetails } from '../task-view';

type Input = ParsedInputOf<typeof GetTaskUcDef>;
type Loaded = { readonly task: TaskAr };
type Fetched = {
  readonly polisName: string;
  readonly goals: TaskGoals;
  readonly people: PolisPeople;
  readonly names: PeopleNames;
};

export class GetTaskUc extends UseCaseFromDef<
  typeof GetTaskUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(GetTaskUcDef, deps, module);
  }

  protected async load({ taskId }: Input) {
    const task = await this.resolve.taskRepo.findById(taskId);
    return task ? ok({ task }) : TaskErrors.NOT_FOUND.err({ taskId });
  }

  protected override async fetch(
    _input: Input,
    { task }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const input = { polisId: task.polisId };
    const polis = await this.call(GetPolisUcDef, input, caller, trace);
    if (!polis.ok) return polis;
    const here = await this.call(GetParticipantsUcDef, input, caller, trace);
    if (!here.ok) return here;
    const userIds = [...task.peopleIds()];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    const company = new Company(polis.value);
    return ok({
      polisName: polis.value.name,
      goals: await goalsOf(this.resolve.projectRepo, [task]),
      people: new PolisPeople(company, here.value.participants),
      names: named.value.names,
    });
  }

  protected async execute(
    _input: Input,
    { task, polisName, goals, people, names }: Loaded & Fetched,
  ) {
    return ok(taskDetails(task, polisName, goals, names, people));
  }
}
