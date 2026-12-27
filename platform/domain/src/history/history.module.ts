import { ModuleDef } from 'dmg-core';
import { PolisModuleDef } from '../polis/contract';
import { ProjectsModuleDef } from '../projects/contract';
import { UserModuleDef } from '../user/contract';
import { HistoryArDef } from './history/history.ar';
import {
  ExternalGetHistoryUcDef,
  GetHistoryUcDef,
} from './history/uc/get-history.uc';
// gen:defs:imports

export const HistoryModuleDef = ModuleDef.define({
  name: 'history',
  label: 'История',
  description:
    'Что менялось в компании, проекте или задаче: один запрос по id. Записи — это события «Полиса» и «Проектов»; своего модуль ничего не хранит и не меняет.',
  dependsOn: [
    UserModuleDef,
    PolisModuleDef,
    ProjectsModuleDef,
    // gen:defs:dependsOn
  ],
  aggregates: [
    HistoryArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    GetHistoryUcDef,
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    // gen:defs:jobs
  ],
});

/**
 * Договор модуля для других приложений: только чтение. Подпись называет
 * продукт — граф приложения пишет лишь «внешний модуль».
 */
export const ExternalHistoryModuleDef = ModuleDef.define({
  name: HistoryModuleDef.name,
  label: 'История (open-polis)',
  description:
    'Что менялось в компании, проекте или задаче, по id: кто, когда, что было и что стало, — для чтения. Записи появляются от действий «Полиса» и «Проектов».',
  external: true,
  dependsOn: [],
  aggregates: [HistoryArDef],
  useCases: [ExternalGetHistoryUcDef],
  reactions: [],
  jobs: [],
});
