import { type ActivityAr, ActivityErrors } from '@polis/domain/activities';
import { CoreErrors, ok, type Trace } from 'dmg-core';
import type { ActivityRepo } from './activity.repo';

export type ActivityAccess = { readonly activity: ActivityAr };

/**
 * Мероприятие по id для команды: есть ли оно и заведшее ли приложение просит.
 * Кто ведёт полис сейчас, не важно: начатое доводит тот, кто начал.
 */
export async function activityAccess(
  repo: ActivityRepo,
  activityId: string,
  trace: Trace,
) {
  const activity = await repo.findById(activityId);
  if (!activity) return ActivityErrors.NOT_FOUND.err({ activityId });
  return trace.channel?.name === activity.app
    ? ok({ activity })
    : CoreErrors.ACCESS_DENIED.err({
        rule: 'activityApp',
        denyMessage:
          'Мероприятие меняет только приложение, которое его завело: сделай это из него, с его подписью.',
      });
}
