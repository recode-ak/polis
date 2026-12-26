import { AppsModuleDef } from '@polis/domain/apps';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import { ListAppsUc } from './app/uc/list-apps.uc';
// gen:defs:imports

/** Резолвер модуля: только зависимости фреймворка, хранить нечего. */
export type AppsDeps = ModuleDeps;

/** Карта «Def → класс» модуля apps (API-05). */
export const appsMap = {
  useCases: {
    listApps: ListAppsUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
    // gen:defs:jobs
  },
} satisfies ModuleMap<typeof AppsModuleDef, AppsDeps, Identified>;

/** Модуль apps с зависимостями — для сборки приложения. */
export function createAppsModule(deps: AppsDeps) {
  return new ModuleFromDef<typeof AppsModuleDef, AppsDeps, Identified>(
    AppsModuleDef,
    appsMap,
    deps,
  );
}
