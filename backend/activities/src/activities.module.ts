import { ActivitiesModuleDef } from '@polis/domain/activities';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import type { ActivityRepo } from './activity/activity.repo';
import { CloseActivityUc } from './activity/uc/close-activity.uc';
import { CountActivitiesUc } from './activity/uc/count-activities.uc';
import { EditActivityUc } from './activity/uc/edit-activity.uc';
import { GetActivityUc } from './activity/uc/get-activity.uc';
import { InviteToActivityUc } from './activity/uc/invite-to-activity.uc';
import { ListActivitiesUc } from './activity/uc/list-activities.uc';
import { MarkActivityUc } from './activity/uc/mark-activity.uc';
import { OpenActivityUc } from './activity/uc/open-activity.uc';
import { SayAbsentUc } from './activity/uc/say-absent.uc';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`) + репозитории. */
export type ActivitiesDeps = ModuleDeps & {
  readonly activityRepo: ActivityRepo;
  // gen:deps
};

/** Карта «Def → класс» модуля activities (API-05). */
export const activitiesMap = {
  useCases: {
    openActivity: OpenActivityUc,
    editActivity: EditActivityUc,
    inviteToActivity: InviteToActivityUc,
    markActivity: MarkActivityUc,
    closeActivity: CloseActivityUc,
    getActivity: GetActivityUc,
    listActivities: ListActivitiesUc,
    countActivities: CountActivitiesUc,
    sayAbsent: SayAbsentUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
    // gen:defs:jobs
  },
} satisfies ModuleMap<typeof ActivitiesModuleDef, ActivitiesDeps, Identified>;

export function createActivitiesModule(deps: ActivitiesDeps) {
  return new ModuleFromDef<
    typeof ActivitiesModuleDef,
    ActivitiesDeps,
    Identified
  >(ActivitiesModuleDef, activitiesMap, deps);
}
