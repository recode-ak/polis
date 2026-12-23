import { ModuleDef } from 'dmg-core';
import { PolisModuleDef } from '../polis/contract';
import { UsersModuleDef } from '../users/contract';
import { ProjectArDef } from './project/project.ar';
import { AcceptStageUcDef } from './project/uc/accept-stage.uc';
import { AddStageUcDef } from './project/uc/add-stage.uc';
import { CreateProjectUcDef } from './project/uc/create-project.uc';
import { GetProjectUcDef } from './project/uc/get-project.uc';
import { StartStageUcDef } from './project/uc/start-stage.uc';
import { SubmitStageUcDef } from './project/uc/submit-stage.uc';
// gen:defs:imports

export const ProjectsModuleDef = ModuleDef.define({
  name: 'projects',
  label: 'Проекты',
  description:
    'Проекты компании, их стадии и приёмка с историей, которую нельзя подчистить. Кто руководит и кто член компании, спрашивает у «Полиса»; состава людей не хранит.',
  dependsOn: [
    UsersModuleDef,
    PolisModuleDef,
    // gen:defs:dependsOn
  ],
  aggregates: [
    ProjectArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    CreateProjectUcDef,
    AddStageUcDef,
    StartStageUcDef,
    SubmitStageUcDef,
    AcceptStageUcDef,
    GetProjectUcDef,
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    // gen:defs:jobs
  ],
});
