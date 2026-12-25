import { ListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  ListOpenProjectsUcDef,
  type ProjectAr,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { type Caller, type Identified, type OutputOf, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';

type Input = ParsedInputOf<typeof ListOpenProjectsUcDef>;
type Loaded = {
  readonly projects: readonly ReturnType<ProjectAr['details']>[];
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
    const projects = all.map((project) => project.details());
    return ok({ projects: projects.filter(({ state }) => state === 'open') });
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
    { projects, polises }: Loaded & Fetched,
  ) {
    return ok(
      polises.flatMap((polis) =>
        projects
          .filter(({ polisId }) => polisId === polis.polisId)
          .toSorted((a, b) => a.since - b.since)
          .map(({ projectId, name, stages }) => ({
            projectId,
            address: `${polis.name}/${name}`,
            stages: stages
              .filter(({ state }) => state !== 'accepted')
              .map(({ stage, name, state }) => ({ stage, name, state })),
          })),
      ),
    );
  }
}
