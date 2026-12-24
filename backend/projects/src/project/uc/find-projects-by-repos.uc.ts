import {
  FindProjectsByReposUcDef,
  type ProjectAr,
  type ProjectsModuleDef,
  RepoAddress,
} from '@polis/domain/projects';
import { ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';

type Input = ParsedInputOf<typeof FindProjectsByReposUcDef>;
type Loaded = { readonly projects: readonly ProjectAr[] };

export class FindProjectsByReposUc extends UseCaseFromDef<
  typeof FindProjectsByReposUcDef,
  ProjectsDeps,
  Loaded
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(FindProjectsByReposUcDef, deps, module);
  }

  protected async load() {
    return ok({ projects: await this.resolve.projectRepo.findAll() });
  }

  protected async execute({ repos }: Input, { projects }: Loaded) {
    return ok(
      repos.flatMap((repo) => {
        const address = RepoAddress.parse(repo);
        const project =
          address && projects.find((candidate) => candidate.occupies(address));
        return project ? [{ repo, projectId: project.uuid }] : [];
      }),
    );
  }
}
