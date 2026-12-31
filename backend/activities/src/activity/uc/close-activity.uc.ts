import {
  type ActivitiesModuleDef,
  CloseActivityUcDef,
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

type Input = ParsedInputOf<typeof CloseActivityUcDef>;

export class CloseActivityUc extends UseCaseFromDef<
  typeof CloseActivityUcDef,
  ActivitiesDeps,
  ActivityAccess,
  Identified
> {
  constructor(deps: ActivitiesDeps, module: typeof ActivitiesModuleDef) {
    super(CloseActivityUcDef, deps, module);
  }

  protected async load(
    { activityId }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    return activityAccess(this.resolve.activityRepo, activityId, trace);
  }

  protected async execute(
    { outcome, reason }: Input,
    { activity }: ActivityAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const now = { at: this.now(), by: caller.subject()?.uuid };
    const res = activity.close({ outcome, reason }, now);
    if (!res.ok) return res;
    if (res.value) uow.register(activity, this.resolve.activityRepo);
    return ok({ closed: res.value });
  }
}
