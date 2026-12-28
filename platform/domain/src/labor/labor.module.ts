import { ModuleDef } from 'dmg-core';
import { ArtifactsModuleDef } from '../artifacts/contract';
import { ExternalPolisModuleDef, PolisModuleDef } from '../polis/contract';
import {
  ExternalProjectsModuleDef,
  ProjectsModuleDef,
} from '../projects/contract';
import { UserModuleDef } from '../user/contract';
import { RecordWorkJobDef } from './work/job/record-work.job';
import {
  ExternalGetProjectWorkUcDef,
  GetProjectWorkUcDef,
} from './work/uc/get-project-work.uc';
import { ExternalGetWorkUcDef, GetWorkUcDef } from './work/uc/get-work.uc';
import { HideWorkUcDef } from './work/uc/hide-work.uc';
import { ListDoneWorkUcDef } from './work/uc/list-done-work.uc';
import { ExternalListWorkUcDef, ListWorkUcDef } from './work/uc/list-work.uc';
import { WorkArDef } from './work/work.ar';
// gen:defs:imports

export const LaborModuleDef = ModuleDef.define({
  name: 'labor',
  label: 'Труд',
  description:
    'Кто, когда, сколько и что сделал по проекту. Записи появляются сами: разобранные сессии забирает у «Артефактов», кладёт в идущую стадию и хранит по одной на кусок. Время считает при чтении: человека — отдельно от агентов, общее — один раз. Вписать часы нельзя; скрыть слова своей записи автор может, время остаётся. Проверяет ли кто-то сделанное и принято ли оно, говорят «Проекты».',
  dependsOn: [
    ArtifactsModuleDef,
    PolisModuleDef,
    ProjectsModuleDef,
    UserModuleDef,
    // gen:defs:dependsOn
  ],
  aggregates: [
    WorkArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    ListWorkUcDef,
    GetWorkUcDef,
    GetProjectWorkUcDef,
    HideWorkUcDef,
    ListDoneWorkUcDef,
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    RecordWorkJobDef,
    // gen:defs:jobs
  ],
});

/**
 * Договор модуля для других приложений: только чтение. Подпись называет
 * продукт — граф приложения пишет лишь «внешний модуль».
 */
export const ExternalLaborModuleDef = ModuleDef.define({
  name: LaborModuleDef.name,
  label: 'Труд (open-polis)',
  description:
    'Что сделано по проекту: сводка, записи работы, время людей и агентов — для чтения. Записи появляются в open-polis сами, по сессиям агентов.',
  external: true,
  dependsOn: [ExternalPolisModuleDef, ExternalProjectsModuleDef],
  aggregates: [WorkArDef],
  useCases: [
    ExternalGetProjectWorkUcDef,
    ExternalListWorkUcDef,
    ExternalGetWorkUcDef,
  ],
  reactions: [],
  jobs: [],
});
