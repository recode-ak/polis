import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  Company,
  CreateProjectUcDef,
  ProjectAr,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import type { Happened } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { authorAlone, checkGoalAlone, isAlone } from '../goal-alone';
import { type ProjectAccess, senderOf } from '../project-access';
import { leaderOf } from '../project-manager';

type Input = ParsedInputOf<typeof CreateProjectUcDef>;

/** Контекст права `canOrganize`; `inside` — правилам своего полиса, `sender` — `sentByPolisOwner`. */
type Loaded = Pick<ProjectAccess, 'company' | 'inside' | 'sender'> & {
  readonly ownPolisId: string | undefined;
};

/** Контекст правил: id, день события, свой полис, руководитель и имя. */
type Fetched = {
  /** Id от приложения; `recorded` — по нему уже есть история. */
  readonly projectId: string | undefined;
  readonly recorded: boolean;
  readonly same: ProjectAr | undefined;
  readonly polisId: string;
  readonly ownPolisId?: string;
  readonly managerId?: string;
  readonly name: string;
  /** Дело верхнее: сверяют с верхними. */
  readonly outerId: undefined;
  readonly others: readonly ProjectAr[];
  readonly happened?: Happened;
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
    { polisId, ownPolisId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    // biome-ignore lint/plugin: API-07 — кто организатор компании, нужно праву
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    if (!polis.ok) return polis;
    const { inside } = polis.value;
    const sender = senderOf(polis.value, trace);
    const company = new Company(polis.value);
    return ok({ company, inside, sender, ownPolisId });
  }

  /** Без человека — только хозяин; человека проверяет право. */
  protected override checkPolicy(led: Loaded, caller: Caller<Identified>) {
    return isAlone(caller)
      ? checkGoalAlone(led)
      : super.checkPolicy(led, caller);
  }

  protected override async fetch(input: Input) {
    const { projectId, polisId, ownPolisId, managerId, name, happened } = input;
    const { projectRepo, records } = this.resolve;
    const same = projectId ? await projectRepo.findById(projectId) : undefined;
    const past = projectId ? await records.of(projectId) : [];
    const recorded = past.length > 0;
    const others = await projectRepo.findByPolis(polisId);
    const id = { projectId, same, recorded };
    return ok({
      ...id,
      polisId,
      ownPolisId,
      managerId,
      name,
      outerId: undefined,
      others,
      happened,
    });
  }

  protected async execute(
    { projectId, ...input }: Input,
    { inside, sender }: Loaded & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const created = ProjectAr.create(
      {
        uuid: projectId ?? crypto.randomUUID(),
        ...input,
        managerId:
          input.managerId ?? leaderOf({ inside }, input.ownPolisId).personId,
      },
      authorAlone({ sender }, caller) ?? this.subject(caller).uuid,
      this.now(),
    );
    if (!created.ok) return created;
    uow.register(created.value, this.resolve.projectRepo);
    return ok({ projectId: created.value.uuid });
  }
}
