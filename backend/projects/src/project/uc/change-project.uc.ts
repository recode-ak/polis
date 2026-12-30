import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  ChangeProjectUcDef,
  type ProjectAr,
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
import {
  type ProjectAccess,
  personAuthor,
  projectAccess,
} from '../project-access';

type Input = ParsedInputOf<typeof ChangeProjectUcDef>;

/** Контекст правила `nameFree`: имени может и не быть; остальные — без своего. */
type Fetched = {
  readonly name: string | undefined;
  readonly ownPolisId: string | undefined;
  readonly outerId: string | undefined;
  readonly others: readonly ProjectAr[];
};

export class ChangeProjectUc extends UseCaseFromDef<
  typeof ChangeProjectUcDef,
  ProjectsDeps,
  ProjectAccess,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ChangeProjectUcDef, deps, module);
  }

  protected async load(
    { projectId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    return projectAccess(this.resolve.projectRepo, projectId, trace, (input) =>
      // biome-ignore lint/plugin: API-07 — кто организатор управляющего полиса и член ли руководитель проекта, нужно праву
      this.call(GetPolisUcDef, input, caller, trace),
    );
  }

  protected override async fetch(
    { projectId, name }: Input,
    { project }: ProjectAccess,
  ) {
    const all = await this.resolve.projectRepo.findByPolis(project.polisId);
    const others = all.filter(({ uuid }) => uuid !== projectId);
    const { ownPolisId, goalId: outerId } = project;
    return ok({ name, ownPolisId, outerId, others });
  }

  protected async execute(
    { projectId: _, ...input }: Input,
    { project, sender }: ProjectAccess & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = personAuthor(sender, this.subject(caller).uuid);
    const res = project.changeDetails(input, by, this.now());
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
