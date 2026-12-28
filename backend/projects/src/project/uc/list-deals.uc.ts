import {
  ListDealsUcDef,
  type ProjectAr,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';

type Input = ParsedInputOf<typeof ListDealsUcDef>;
type Loaded = { readonly deals: readonly ProjectAr[] };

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
    if (projectIds)
      return ok({ deals: await projectRepo.findByIds(projectIds) });
    const polises = new Set(polisIds ?? (polisId ? [polisId] : []));
    const all = await projectRepo.findAll();
    return ok({ deals: all.filter((deal) => polises.has(managing(deal))) });
  }

  protected async execute(_input: Input, { deals }: Loaded) {
    return ok(
      deals.map((deal) => {
        const { projectId, name, result, ...rest } = deal.details();
        const { ownPolisId, due, stages, dropped, progress, closed } = rest;
        const { accepted, total } = progress;
        return {
          ...{ projectId, name, result, polisId: managing(deal) },
          stages: [...stages, ...dropped].map(({ stage, name }) => ({
            stage,
            name,
          })),
          ...(ownPolisId && { ownPolisId }),
          ...(due && { due }),
          ...(total > 0 && { stageCount: { accepted, total } }),
          ...(closed && { closed: true as const }),
        };
      }),
    );
  }
}
