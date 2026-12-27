import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  MoveProjectUcDef,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { type PlaceAccess, placeAccess } from '../project-access';

type Input = ParsedInputOf<typeof MoveProjectUcDef>;

export class MoveProjectUc extends UseCaseFromDef<
  typeof MoveProjectUcDef,
  ProjectsDeps,
  PlaceAccess
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(MoveProjectUcDef, deps, module);
  }

  protected async load(
    { projectId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    return placeAccess(
      this.resolve.projectRepo,
      projectId,
      trace,
      // biome-ignore lint/plugin: API-07 — кто организатор полиса, где стоит дело, нужно праву
      (input) => this.call(GetPolisUcDef, input, caller, trace),
    );
  }

  protected async execute(
    { current }: Input,
    { project }: PlaceAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const res = project.move(current, this.subject(caller).uuid, this.now());
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
