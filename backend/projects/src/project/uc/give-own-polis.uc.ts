import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  type Acceptors,
  Company,
  GiveOwnPolisUcDef,
  type ProjectAr,
  ProjectErrors,
  type ProjectsModuleDef,
  type TaskAr,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { acceptorsOf, type ProjectAccess, senderOf } from '../project-access';
import { ownPolisOf } from '../project-manager';

type Input = ParsedInputOf<typeof GiveOwnPolisUcDef>;

/**
 * Контекст права `canOrganize` и правил: полис — всегда тот, где дело стоит.
 * `projectAccess` не годится: повтору он дал бы уже свой полис проекта, и давший
 * услышал бы «нет прав» вместо «уже проект».
 */
type Loaded = Omit<ProjectAccess, 'polisId'>;

/**
 * Контекст правил своего полиса и `insideClosed`. Правилу хватит задач цели:
 * дел внутри неё не бывает, а `inside` из `Loaded` — о полисе, где она стоит.
 */
type Fetched = {
  readonly polisId: string;
  readonly ownPolisId: string;
  readonly others: readonly ProjectAr[];
  readonly within: readonly ProjectAr[];
  readonly tasks: readonly TaskAr[];
  /** Кто вправе принимать в своём полисе. */
  readonly acceptors: Acceptors;
};

export class GiveOwnPolisUc extends UseCaseFromDef<
  typeof GiveOwnPolisUcDef,
  ProjectsDeps,
  Loaded,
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
    const project = await this.resolve.projectRepo.findById(projectId);
    if (!project) return ProjectErrors.NOT_FOUND.err({ projectId });
    const { polisId } = project;
    // biome-ignore lint/plugin: API-07 — кто организатор полиса, где стоит дело, нужно праву
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    if (!polis.ok) return polis;
    const { inside } = polis.value;
    const sender = senderOf(polis.value, trace);
    return ok({ project, company: new Company(polis.value), inside, sender });
  }

  protected override async fetch(
    { ownPolisId }: Input,
    { project, inside }: Loaded,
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
      ...{ polisId, ownPolisId, others, within: [], tasks },
      acceptors: acceptors.value,
    });
  }

  protected async execute(
    { ownPolisId, reason }: Input,
    { project, inside, acceptors }: Loaded & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const { name, leader } = ownPolisOf({ inside }, ownPolisId);
    const ownPolis = { polisId: ownPolisId, name };
    const res = project.giveOwnPolis(
      { ownPolis, managerId: leader.personId, reason, acceptors },
      this.subject(caller).uuid,
      this.now(),
    );
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
