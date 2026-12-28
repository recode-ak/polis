import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  type Acceptors,
  Company,
  GiveOwnPolisUcDef,
  type ProjectAr,
  type ProjectsModuleDef,
  type TaskAr,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok, type ReadonlyAr } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { acceptorsOf, type PlaceAccess, placeAccess } from '../project-access';
import { ownPolisOf } from '../project-manager';

type Input = ParsedInputOf<typeof GiveOwnPolisUcDef>;

/**
 * Контекст правил своего полиса и `insideClosed`: у цели это вложенные и
 * задачи, а `inside` из `PlaceAccess` — о полисе, где она стоит.
 */
type Fetched = {
  readonly polisId: string;
  readonly ownPolisId: string;
  readonly others: readonly ProjectAr[];
  readonly within: readonly ReadonlyAr<ProjectAr>[];
  readonly tasks: readonly TaskAr[];
  /** Кто вправе принимать в своём полисе. */
  readonly acceptors: Acceptors;
};

export class GiveOwnPolisUc extends UseCaseFromDef<
  typeof GiveOwnPolisUcDef,
  ProjectsDeps,
  PlaceAccess,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(GiveOwnPolisUcDef, deps, module);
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

  protected override async fetch(
    { ownPolisId }: Input,
    { project, tree, inside }: PlaceAccess,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const { polisId } = project;
    // Нет такого внутри — людей не спрашивают: его отсеет `ownPolisHere`.
    const own = inside.find((one) => one.polisId === ownPolisId);
    const acceptors = await acceptorsOf(
      new Company({ members: own?.members ?? [], closed: own?.closed }),
      ownPolisId,
      own && project.acceptorId,
      (input) => this.call(GetParticipantsUcDef, input, caller, trace),
    );
    if (!acceptors.ok) return acceptors;
    const others = await this.resolve.projectRepo.findByPolis(polisId);
    const tasks = await this.resolve.taskRepo.findByPolis(polisId);
    return ok({
      ...{ polisId, ownPolisId, others, tasks },
      ...{ within: tree.inside(project.uuid) },
      acceptors: acceptors.value,
    });
  }

  protected async execute(
    { ownPolisId, reason }: Input,
    { project, inside, acceptors }: PlaceAccess & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const { name, leader, ownerApp } = ownPolisOf({ inside }, ownPolisId);
    const ownPolis = { polisId: ownPolisId, name };
    const res = project.giveOwnPolis(
      { ownPolis, managerId: leader.personId, reason, acceptors },
      this.subject(caller).uuid,
      this.now(),
      ownerApp,
    );
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
