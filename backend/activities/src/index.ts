// Вход пакета реализации activities для корня сборки (ARC-07, D-52):
// фабрика модуля и хранилища. UC снаружи не видны.
export {
  type ActivitiesDeps,
  createActivitiesModule,
} from './activities.module';
export type { ActivityRepo } from './activity/activity.repo';
export { activitiesStore } from './infra/activities.store';
export { ActivitySqliteRepo } from './infra/activity.sqlite-repo';
// gen:exports
