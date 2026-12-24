import { ModuleDef } from 'dmg-core';
import { ArtifactsModuleDef } from '../artifacts/contract';
import { PolisModuleDef } from '../polis/contract';
import { ProjectsModuleDef } from '../projects/contract';
import { UserModuleDef } from '../user/contract';
import { RecordWorkJobDef } from './work/job/record-work.job';
import { ListWorkUcDef } from './work/uc/list-work.uc';
import { WorkArDef } from './work/work.ar';
// gen:defs:imports

export const LaborModuleDef = ModuleDef.define({
  name: 'labor',
  label: 'Труд',
  description:
    'Кто, когда и что сделал по проекту. Записи появляются сами: разобранные сессии забирает у «Артефактов» и хранит по одной на кусок. Проверяет ли кто-то сделанное и принято ли оно, говорят «Проекты».',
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
