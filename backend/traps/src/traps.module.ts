import { TrapsModuleDef } from '@polis/domain/traps';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import type { TrapRepo } from './trap/trap.repo';
import { EditTrapUc } from './trap/uc/edit-trap.uc';
import { FindTrapsUc } from './trap/uc/find-traps.uc';
import { OpenTrapUc } from './trap/uc/open-trap.uc';
import { OutdateTrapUc } from './trap/uc/outdate-trap.uc';
import { RecordTrapUc } from './trap/uc/record-trap.uc';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`) + репозитории. */
export type TrapsDeps = ModuleDeps & {
  readonly trapRepo: TrapRepo;
  // gen:deps
};

/** Карта «Def → класс» модуля traps (API-05). */
export const trapsMap = {
  useCases: {
    findTraps: FindTrapsUc,
    openTrap: OpenTrapUc,
    recordTrap: RecordTrapUc,
    editTrap: EditTrapUc,
    outdateTrap: OutdateTrapUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
    // gen:defs:jobs
  },
} satisfies ModuleMap<typeof TrapsModuleDef, TrapsDeps, Identified>;

/** Модуль traps с зависимостями — для сборки приложения. */
export function createTrapsModule(deps: TrapsDeps) {
  return new ModuleFromDef<typeof TrapsModuleDef, TrapsDeps, Identified>(
    TrapsModuleDef,
    trapsMap,
    deps,
  );
}
