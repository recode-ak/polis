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

  protected async load({ polisId, projectIds }: Input) {
    const { projectRepo } = this.resolve;
    if (projectIds)
      return ok({ deals: await projectRepo.findByIds(projectIds) });
    const all = await projectRepo.findAll();
    return ok({ deals: all.filter((deal) => managing(deal) === polisId) });
  }

  protected async execute(_input: Input, { deals }: Loaded) {
    return ok(
      deals.map((deal) => {
        const { projectId, name, stages, dropped } = deal.details();
        return {
          ...{ projectId, name, polisId: managing(deal) },
          ...(deal.goalId && { goalId: deal.goalId }),
          stages: [...stages, ...dropped].map(({ stage, name }) => ({
            stage,
            name,
          })),
        };
      }),
    );
  }
}
