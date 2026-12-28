import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  AddGoalUcDef,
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
import { type PlaceAccess, placeAccess } from '../project-access';
import { leaderOf } from '../project-manager';

type Input = ParsedInputOf<typeof AddGoalUcDef>;

/** Контекст правил новой цели; `project` в нём — внешняя. */
type Fetched = {
  readonly projectId: string | undefined;
  /** По этому id уже есть история. */
  readonly recorded: boolean;
  readonly same: ProjectAr | undefined;
  readonly outerId: string;
  readonly adds: 'goal';
  readonly before?: string;
  readonly managerId?: string;
  readonly name: string;
  readonly others: readonly ProjectAr[];
  readonly happened?: Happened;
};

export class AddGoalUc extends UseCaseFromDef<
  typeof AddGoalUcDef,
  ProjectsDeps,
  PlaceAccess,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(AddGoalUcDef, deps, module);
  }

  protected async load(
    { goalId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    return placeAccess(this.resolve.projectRepo, goalId, trace, (input) =>
      // biome-ignore lint/plugin: API-07 — кто организатор полиса и члены ли руководители внешних, нужно праву
      this.call(GetPolisUcDef, input, caller, trace),
    );
  }

  /**
   * Без человека — только хозяин. Свой полис у внешней назовёт правило: ответ
   * тот же, что человеку.
   */
  protected override checkPolicy(
    access: PlaceAccess,
    caller: Caller<Identified>,
  ) {
    return isAlone(caller)
      ? checkGoalAlone({ sender: access.sender, ownPolisId: undefined })
      : super.checkPolicy(access, caller);
  }

  protected override async fetch(input: Input, { project }: PlaceAccess) {
    const { goalId: outerId, projectId, name, before, happened } = input;
    const { projectRepo, records } = this.resolve;
    const same = projectId ? await projectRepo.findById(projectId) : undefined;
    const past = projectId ? await records.of(projectId) : [];
    return ok({
      ...{ projectId, same, recorded: past.length > 0 },
      ...{ outerId, adds: 'goal' as const, before, name, happened },
      managerId: input.managerId ?? project.managerId,
      others: await projectRepo.findByPolis(project.polisId),
    });
  }

  protected async execute(
    { goalId, projectId, check, before, managerId: _, ...content }: Input,
    { project, tree, inside, sender, managerId }: PlaceAccess & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const next = tree.inside(goalId).find(({ uuid }) => uuid === before);
    const created = ProjectAr.create(
      {
        ...content,
        uuid: projectId ?? crypto.randomUUID(),
        polisId: project.polisId,
        managerId: managerId ?? leaderOf({ inside }).personId,
        inside: {
          goal: { projectId: goalId, name: project.name },
          order: tree.placeFor(goalId, before),
          check,
          before: next && { projectId: next.uuid, name: next.name },
        },
      },
      authorAlone({ sender }, caller) ?? this.subject(caller).uuid,
      this.now(),
    );
    if (!created.ok) return created;
    uow.register(created.value, this.resolve.projectRepo);
    return ok({ projectId: created.value.uuid });
  }
}
