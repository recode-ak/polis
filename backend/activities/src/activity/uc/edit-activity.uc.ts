import {
  type ActivitiesModuleDef,
  EditActivityUcDef,
} from '@polis/domain/activities';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ActivitiesDeps } from '../../activities.module';
import { type ActivityAccess, activityAccess } from '../activity-access';

type Input = ParsedInputOf<typeof EditActivityUcDef>;

export class EditActivityUc extends UseCaseFromDef<
  typeof EditActivityUcDef,
  ActivitiesDeps,
  ActivityAccess,
  Identified
> {
  constructor(deps: ActivitiesDeps, module: typeof ActivitiesModuleDef) {
    super(EditActivityUcDef, deps, module);
  }

  protected async load(
    { activityId }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    return activityAccess(this.resolve.activityRepo, activityId, trace);
  }

  protected async execute(
    { activityId: _, ...said }: Input,
    { activity }: ActivityAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const now = { at: this.now(), by: caller.subject()?.uuid };
    const res = activity.edit(said, now);
    if (!res.ok) return res;
    if (res.value) uow.register(activity, this.resolve.activityRepo);
    return ok({ changed: res.value });
  }
}
