import { PolisModuleDef } from '@polis/domain/polis';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import type { PolisRepo } from './polis/polis.repo';
import { GetPolisUc } from './polis/uc/get-polis.uc';
import { GetPolisHistoryUc } from './polis/uc/get-polis-history.uc';
import { ListPolisesUc } from './polis/uc/list-polises.uc';
import { RegisterPolisUc } from './polis/uc/register-polis.uc';
import { SetVoicePathUc } from './polis/uc/set-voice-path.uc';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`) + репозитории. */
export type PolisDeps = ModuleDeps & {
  readonly polisRepo: PolisRepo;
  // gen:deps
};

/** Карта «Def → класс» модуля polis (API-05). */
export const polisMap = {
  useCases: {
    registerPolis: RegisterPolisUc,
    setVoicePath: SetVoicePathUc,
    listPolises: ListPolisesUc,
    getPolis: GetPolisUc,
    getPolisHistory: GetPolisHistoryUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
    // gen:defs:jobs
  },
} satisfies ModuleMap<typeof PolisModuleDef, PolisDeps, Identified>;

/** Модуль polis с зависимостями — для сборки приложения. */
export function createPolisModule(deps: PolisDeps) {
  return new ModuleFromDef<typeof PolisModuleDef, PolisDeps, Identified>(
    PolisModuleDef,
    polisMap,
    deps,
  );
}
