import {
  type ActivitiesModuleDef,
  CountActivitiesUcDef,
} from '@polis/domain/activities';
import { ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { ActivitiesDeps } from '../../activities.module';
import type { CountedLine } from '../activity.repo';

type Input = ParsedInputOf<typeof CountActivitiesUcDef>;

export class CountActivitiesUc extends UseCaseFromDef<
  typeof CountActivitiesUcDef,
  ActivitiesDeps,
  CountedLine[]
> {
  constructor(deps: ActivitiesDeps, module: typeof ActivitiesModuleDef) {
    super(CountActivitiesUcDef, deps, module);
  }

  protected async load(input: Input) {
    return ok(await this.resolve.activityRepo.count(input));
  }

  protected async execute(_input: Input, items: CountedLine[]) {
    return ok({ items });
  }
}
