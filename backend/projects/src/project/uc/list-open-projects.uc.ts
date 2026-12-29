import { ListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  GoalTree,
  ListOpenProjectsUcDef,
  NO_STAGES,
  type ProjectAr,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { type Caller, type Identified, type OutputOf, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { byAge } from '../project-view';

type Input = ParsedInputOf<typeof ListOpenProjectsUcDef>;
type Loaded = {
  readonly projects: readonly ProjectAr[];
  readonly tree: GoalTree;
};
type Fetched = { readonly polises: OutputOf<typeof ListPolisesUcDef> };

export class ListOpenProjectsUc extends UseCaseFromDef<
  typeof ListOpenProjectsUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ListOpenProjectsUcDef, deps, module);
  }

  protected async load() {
    const all = await this.resolve.projectRepo.findAll();
    const projects = all.filter(({ isOpen }) => isOpen).toSorted(byAge);
    return ok({ projects, tree: new GoalTree(all) });
  }

  protected override async fetch(
    _input: Input,
    _loaded: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const polises = await this.call(ListPolisesUcDef, {}, caller, trace);
    return polises.ok ? ok({ polises: polises.value }) : polises;
  }

  /** По компаниям и по дню заведения: в хранилище порядок другой. */
  protected async execute(
    _input: Input,
    { projects, tree, polises }: Loaded & Fetched,
  ) {
    return ok(
      polises.flatMap((polis) =>
        projects
          .filter(({ polisId }) => polisId === polis.polisId)
          .map((project) => ({
            projectId: project.uuid,
            address: [polis, ...tree.outside(project), project]
              .map(({ name }) => name)
              .join('/'),
            ...(project.goalId && { goalId: project.goalId }),
            ...(project.runningSince !== undefined && {
              runningSince: project.runningSince,
            }),
            stages: NO_STAGES.stages,
          })),
      ),
    );
  }
}
