import { ModuleDef } from 'dmg-core';
import { ArtifactsModuleDef } from '../artifacts/contract';
import { PolisModuleDef } from '../polis/contract';
import { ProjectsModuleDef } from '../projects/contract';
import { UserModuleDef } from '../user/contract';
import { RecordWorkJobDef } from './work/job/record-work.job';
import { GetProjectWorkUcDef } from './work/uc/get-project-work.uc';
import { GetWorkUcDef } from './work/uc/get-work.uc';
import { HideWorkUcDef } from './work/uc/hide-work.uc';
import { ListWorkUcDef } from './work/uc/list-work.uc';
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
