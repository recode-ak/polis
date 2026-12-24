import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  ConnectRepoUcDef,
  type ProjectAr,
  ProjectErrors,
  type ProjectsModuleDef,
  RepoAddress,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { type ProjectAccess, projectAccess } from '../project-access';

type Input = ParsedInputOf<typeof ConnectRepoUcDef>;

/** Контекст правила `repoFree`: остальные проекты всех компаний. */
type Fetched = {
  readonly repo: RepoAddress;
  readonly others: readonly ProjectAr[];
};

export class ConnectRepoUc extends UseCaseFromDef<
  typeof ConnectRepoUcDef,
  ProjectsDeps,
  ProjectAccess,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ConnectRepoUcDef, deps, module);
  }

  protected async load(
    { projectId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    return projectAccess(this.resolve.projectRepo, projectId, (input) =>
      // biome-ignore lint/plugin: API-07 — кто руководит компанией, нужно праву
      this.call(GetPolisUcDef, input, caller, trace),
    );
  }

  /** Адрес разбирается после права: посторонний о нём ничего не узнаёт. */
  protected override async fetch({ projectId, repo: said }: Input) {
    const repo = RepoAddress.parse(said);
    if (!repo) return ProjectErrors.REPO_ADDRESS_INVALID.err();
    const all = await this.resolve.projectRepo.findAll();
    return ok({ repo, others: all.filter(({ uuid }) => uuid !== projectId) });
  }

  protected async execute(
    _: Input,
    { project, repo }: ProjectAccess & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const res = project.connectRepo(repo, by, this.now());
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
