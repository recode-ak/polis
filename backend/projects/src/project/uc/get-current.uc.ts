import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  Company,
  GetCurrentUcDef,
  GoalTree,
  PolisPeople,
  type ProjectAr,
  type ProjectsModuleDef,
  type TaskAr,
} from '@polis/domain/projects';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { taskDetails } from '../../task/task-view';
import { ProjectManagers } from '../project-manager';
import { listedProjects, peopleOf } from '../project-view';

type Input = ParsedInputOf<typeof GetCurrentUcDef>;
type Loaded = {
  readonly goals: readonly ReturnType<ProjectAr['summary']>[];
  readonly tasks: readonly TaskAr[];
  readonly tree: GoalTree;
};
type Fetched = {
  readonly polisName: string;
  readonly closed: boolean;
  readonly managers: ProjectManagers;
  readonly people: PolisPeople;
  readonly names: PeopleNames;
};

export class GetCurrentUc extends UseCaseFromDef<
  typeof GetCurrentUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(GetCurrentUcDef, deps, module);
  }

  protected async load({ polisId }: Input) {
    const projects = await this.resolve.projectRepo.findByPolis(polisId);
    const tasks = await this.resolve.taskRepo.findByPolis(polisId);
    return ok({
      goals: projects
        .filter((project) => project.isCurrent && project.isOpen)
        .map((project) => project.summary()),
      tasks: tasks.filter((task) => task.isOpen && task.goalId === undefined),
      tree: new GoalTree(projects),
    });
  }

  protected override async fetch(
    { polisId }: Input,
    { goals, tasks }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const input = { polisId };
    // Без `nested`: у целей своего полиса нет.
    const polis = await this.call(GetPolisUcDef, input, caller, trace);
    if (!polis.ok) return polis;
    const here = await this.call(GetParticipantsUcDef, input, caller, trace);
    if (!here.ok) return here;
    const userIds = [
      ...peopleOf(goals),
      ...tasks.flatMap((task) => task.peopleIds()),
    ];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    const { names } = named.value;
    const company = new Company(polis.value);
    return ok({
      polisName: polis.value.name,
      closed: company.isClosed,
      managers: new ProjectManagers(polis.value, names),
      people: new PolisPeople(company, here.value.participants),
      names,
    });
  }

  protected async execute(_input: Input, loaded: Loaded & Fetched) {
    const { goals, tasks, tree, polisName, closed, managers, people, names } =
      loaded;
    // Открытое в закрытом полисе остаётся — но никто им уже не занят.
    if (closed) return ok({ goals: [], tasks: [] });
    return ok({
      goals: listedProjects(goals, managers, names, tree),
      tasks: tasks.map((task) =>
        taskDetails(task, polisName, new Map(), names, people),
      ),
    });
  }
}
