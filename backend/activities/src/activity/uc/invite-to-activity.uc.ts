import {
  type ActivitiesModuleDef,
  InviteToActivityUcDef,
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

type Input = ParsedInputOf<typeof InviteToActivityUcDef>;

export class InviteToActivityUc extends UseCaseFromDef<
  typeof InviteToActivityUcDef,
  ActivitiesDeps,
  ActivityAccess,
  Identified
> {
  constructor(deps: ActivitiesDeps, module: typeof ActivitiesModuleDef) {
    super(InviteToActivityUcDef, deps, module);
  }

  protected async load(
    { activityId }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    return activityAccess(this.resolve.activityRepo, activityId, trace);
  }

  protected async execute(
    { people }: Input,
    { activity }: ActivityAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const now = { at: this.now(), by: caller.subject()?.uuid };
    const res = activity.invite(people, now);
    if (!res.ok) return res;
    if (res.value.length > 0) uow.register(activity, this.resolve.activityRepo);
    return ok({ invited: res.value });
  }
}
