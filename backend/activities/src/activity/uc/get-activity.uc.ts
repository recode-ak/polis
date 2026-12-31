import {
  type ActivitiesModuleDef,
  ActivityErrors,
  GetActivityUcDef,
} from '@polis/domain/activities';
import { ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { ActivitiesDeps } from '../../activities.module';
import type { ActivityAccess } from '../activity-access';

type Input = ParsedInputOf<typeof GetActivityUcDef>;

export class GetActivityUc extends UseCaseFromDef<
  typeof GetActivityUcDef,
  ActivitiesDeps,
  ActivityAccess
> {
  constructor(deps: ActivitiesDeps, module: typeof ActivitiesModuleDef) {
    super(GetActivityUcDef, deps, module);
  }

  protected async load({ activityId }: Input) {
    const activity = await this.resolve.activityRepo.findById(activityId);
    return activity
      ? ok({ activity })
      : ActivityErrors.NOT_FOUND.err({ activityId });
  }

  protected async execute(_input: Input, { activity }: ActivityAccess) {
    return ok(activity.details());
  }
}
