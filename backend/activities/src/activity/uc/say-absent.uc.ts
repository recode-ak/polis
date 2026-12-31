import {
  type ActivitiesModuleDef,
  SayAbsentUcDef,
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

type Input = ParsedInputOf<typeof SayAbsentUcDef>;

export class SayAbsentUc extends UseCaseFromDef<
  typeof SayAbsentUcDef,
  ActivitiesDeps,
  ActivityAccess,
  Identified
> {
  constructor(deps: ActivitiesDeps, module: typeof ActivitiesModuleDef) {
    super(SayAbsentUcDef, deps, module);
  }

  protected async load(
    { activityId }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    return activityAccess(this.resolve.activityRepo, activityId, trace);
  }

  protected async execute(
    _input: Input,
    { activity }: ActivityAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const res = activity.sayAbsent({ at: this.now(), by });
    if (!res.ok) return res;
    const changed = res.value;
    if (changed) uow.register(activity, this.resolve.activityRepo);
    return ok({ changed });
  }
}
