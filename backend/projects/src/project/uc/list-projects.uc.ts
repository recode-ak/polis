import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  GoalTree,
  ListProjectsUcDef,
  type ProjectAr,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { ProjectManagers } from '../project-manager';
import { listedProjects, peopleOf } from '../project-view';

type Input = ParsedInputOf<typeof ListProjectsUcDef>;
type Loaded = {
  readonly projects: readonly ReturnType<ProjectAr['summary']>[];
  readonly tree: GoalTree;
};
type Fetched = {
  readonly managers: ProjectManagers;
  readonly names: PeopleNames;
};

export class ListProjectsUc extends UseCaseFromDef<
  typeof ListProjectsUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ListProjectsUcDef, deps, module);
  }

  protected async load({ polisId, personId }: Input) {
    const here = await this.resolve.projectRepo.findByPolis(polisId);
    // Вложенную называет её внешняя: прежний клиент показал бы её отдельным делом.
    const all = here.filter(({ goalId }) => goalId === undefined);
    const tree = new GoalTree(here);
    const projects = personId ? await this.goalsOf(personId, all, tree) : all;
    return ok({ projects: projects.map((project) => project.summary()), tree });
  }

  /** Те из них, где есть работа этого человека, и закрытая: в самой или глубже. */
  private async goalsOf(
    personId: string,
    all: readonly ProjectAr[],
    tree: GoalTree,
  ) {
    const inside = new Map(
      all.map(({ uuid }) => {
        const below = tree.below(uuid).map((goal) => goal.uuid);
        return [uuid, [uuid, ...below]] as const;
      }),
    );
    const goalIds = new Set([...inside.values()].flat());
    const tasks = await this.resolve.taskRepo.findByGoals(goalIds);
    const work = tasks.filter((task) => task.isWorkOf(personId));
    const own = new Set(work.map(({ goalId }) => goalId));
    return all.filter(({ uuid }) =>
      inside.get(uuid)?.some((goalId) => own.has(goalId)),
    );
  }

  protected override async fetch(
    { polisId }: Input,
    { projects }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    // `nested`: свой полис дела мог стать компанией, а кто ведёт вложенную, без
    // него не говорят.
    const input = { polisId, nested: true };
    const polis = await this.call(GetPolisUcDef, input, caller, trace);
    if (!polis.ok) return polis;
    const userIds = peopleOf(projects);
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    const { names } = named.value;
    return ok({ managers: new ProjectManagers(polis.value, names), names });
  }

  protected async execute(
    _input: Input,
    { projects, tree, managers, names }: Loaded & Fetched,
  ) {
    return ok(listedProjects(projects, managers, names, tree));
  }
}
