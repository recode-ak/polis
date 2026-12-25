import type { RecordLog } from '@polis/be-app';
import { HistoryModuleDef } from '@polis/domain/history';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import { GetHistoryUc } from './history/uc/get-history.uc';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`) и события объектов. */
export type HistoryDeps = ModuleDeps & {
  readonly records: RecordLog;
  // gen:deps
};

/** Карта «Def → класс» модуля history (API-05). */
export const historyMap = {
  useCases: {
    getHistory: GetHistoryUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
    // gen:defs:jobs
  },
} satisfies ModuleMap<typeof HistoryModuleDef, HistoryDeps, Identified>;

/** Модуль history с зависимостями — для сборки приложения. */
export function createHistoryModule(deps: HistoryDeps) {
  return new ModuleFromDef<typeof HistoryModuleDef, HistoryDeps, Identified>(
    HistoryModuleDef,
    historyMap,
    deps,
  );
}
