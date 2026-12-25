import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  Company,
  CreateProjectUcDef,
  ProjectAr,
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

type Input = ParsedInputOf<typeof CreateProjectUcDef>;

/** Контекст права `canOrganize`. */
type Loaded = { readonly company: Company };

/** Контекст правил `managerIsMember` и `nameFree`. */
type Fetched = {
  readonly managerId: string;
  readonly name: string;
  readonly others: readonly ProjectAr[];
};

export class CreateProjectUc extends UseCaseFromDef<
  typeof CreateProjectUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(CreateProjectUcDef, deps, module);
  }

  protected async load(
    { polisId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    // biome-ignore lint/plugin: API-07 — кто организатор компании, нужно праву
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    return polis.ok ? ok({ company: new Company(polis.value) }) : polis;
  }

  protected override async fetch({ polisId, managerId, name }: Input) {
    const others = await this.resolve.projectRepo.findByPolis(polisId);
    return ok({ managerId, name, others });
  }

  protected async execute(
    input: Input,
    _: Loaded & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const created = ProjectAr.create(
      { uuid: crypto.randomUUID(), ...input },
      this.subject(caller).uuid,
      this.now(),
    );
    if (!created.ok) return created;
    uow.register(created.value, this.resolve.projectRepo);
    return ok({ projectId: created.value.uuid });
  }
}
