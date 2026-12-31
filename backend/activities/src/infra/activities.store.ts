import { ActivitiesModuleDef } from '@polis/domain/activities/contract';
import type { Clock } from 'dmg-core/app';
import { SqliteStore } from 'dmg-core/app/sqlite';

/** База мероприятий. Исходящих у неё нет: вестей о мероприятиях не бывает. */
export const activitiesStore = (spec: {
  readonly path: string;
  readonly clock: Clock;
}): SqliteStore => new SqliteStore({ ...spec, modules: [ActivitiesModuleDef] });
