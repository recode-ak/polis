import {
  type ActivitiesModuleDef,
  ListActivitiesUcDef,
} from '@polis/domain/activities';
import { pageOf } from '@polis/kernel';
import { ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { ActivitiesDeps } from '../../activities.module';
import type { ListedActivities } from '../activity.repo';

type Input = ParsedInputOf<typeof ListActivitiesUcDef>;

export class ListActivitiesUc extends UseCaseFromDef<
  typeof ListActivitiesUcDef,
  ActivitiesDeps,
  ListedActivities
> {
  constructor(deps: ActivitiesDeps, module: typeof ActivitiesModuleDef) {
    super(ListActivitiesUcDef, deps, module);
  }

  protected async load(input: Input) {
    return ok(await this.resolve.activityRepo.findListed(input));
  }

  protected async execute(input: Input, { found, total }: ListedActivities) {
    const items = found.map((activity) => activity.details());
    return ok(pageOf(items, input, total));
  }
}
