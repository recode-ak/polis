import {
  type ActivitiesModuleDef,
  MarkActivityUcDef,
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

type Input = ParsedInputOf<typeof MarkActivityUcDef>;

export class MarkActivityUc extends UseCaseFromDef<
  typeof MarkActivityUcDef,
  ActivitiesDeps,
  ActivityAccess,
  Identified
> {
  constructor(deps: ActivitiesDeps, module: typeof ActivitiesModuleDef) {
    super(MarkActivityUcDef, deps, module);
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
    const res = activity.mark(said, now);
    if (!res.ok) return res;
    if (res.value.changed) uow.register(activity, this.resolve.activityRepo);
    return ok(res.value);
  }
}
