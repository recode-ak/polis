import { LaborModuleDef } from '@polis/domain/labor';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import { RecordWorkJob } from './work/job/record-work.job';
import { ListWorkUc } from './work/uc/list-work.uc';
import type { WorkRepo } from './work/work.repo';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`) + репозитории. */
export type LaborDeps = ModuleDeps & {
  readonly workRepo: WorkRepo;
  // gen:deps
};

/** Карта «Def → класс» модуля labor (API-05). */
export const laborMap = {
  useCases: {
    listWork: ListWorkUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
    recordWork: RecordWorkJob,
    // gen:defs:jobs
  },
} satisfies ModuleMap<typeof LaborModuleDef, LaborDeps, Identified>;

/** Модуль labor с зависимостями — для сборки приложения. */
export function createLaborModule(deps: LaborDeps) {
  return new ModuleFromDef<typeof LaborModuleDef, LaborDeps, Identified>(
    LaborModuleDef,
    laborMap,
    deps,
  );
}
