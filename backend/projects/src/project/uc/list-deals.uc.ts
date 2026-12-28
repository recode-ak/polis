import {
  GoalTree,
  ListDealsUcDef,
  type ProjectAr,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';

type Input = ParsedInputOf<typeof ListDealsUcDef>;
type Loaded = {
  readonly deals: readonly ProjectAr[];
  /** Вложенные всех полисов: счёт нужен и делу, названному по id. */
  readonly nested: GoalTree;
};

/** Свой полис дела, а нет его — тот, где цель стоит. */
const managing = (deal: ProjectAr) => deal.ownPolisId ?? deal.polisId;

export class ListDealsUc extends UseCaseFromDef<
  typeof ListDealsUcDef,
  ProjectsDeps,
  Loaded,
  Identified
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ListDealsUcDef, deps, module);
  }

  protected async load({ polisId, polisIds, projectIds }: Input) {
    const { projectRepo } = this.resolve;
    const all = await projectRepo.findAll();
    const nested = new GoalTree(all.filter(({ goalId }) => goalId));
    const named = new Set(projectIds);
    const polises = new Set(polisIds ?? (polisId ? [polisId] : []));
    const deals = all.filter((deal) =>
      projectIds ? named.has(deal.uuid) : polises.has(managing(deal)),
    );
    return ok({ deals, nested });
  }

  protected async execute(_input: Input, { deals, nested }: Loaded) {
    return ok(
      deals.map((deal) => {
        const { projectId, name, result, ...rest } = deal.details();
        const { ownPolisId, due, stages, dropped, progress, closed } = rest;
        const { accepted, total } = progress;
        const goals = nested.count(projectId);
        return {
          ...{ projectId, name, result, polisId: managing(deal) },
          ...(deal.goalId && { goalId: deal.goalId }),
          stages: [...stages, ...dropped].map(({ stage, name }) => ({
            stage,
            name,
          })),
          ...(ownPolisId && { ownPolisId }),
          ...(due && { due }),
          ...(total > 0 && { stageCount: { accepted, total } }),
          ...(goals && { goals }),
          ...(closed && { closed: true as const }),
        };
      }),
    );
  }
}
