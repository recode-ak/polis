import { ModuleDef } from 'dmg-core';
import { ExternalPolisModuleDef, PolisModuleDef } from '../polis/contract';
import { UserModuleDef } from '../user/contract';
import { ProjectArDef } from './project/project.ar';
import { AcceptStageUcDef } from './project/uc/accept-stage.uc';
import { AddStageUcDef } from './project/uc/add-stage.uc';
import { AssignManagerUcDef } from './project/uc/assign-manager.uc';
import { ChangeProjectUcDef } from './project/uc/change-project.uc';
import { ChangeStageUcDef } from './project/uc/change-stage.uc';
import { CompleteProjectUcDef } from './project/uc/complete-project.uc';
import { ConnectRepoUcDef } from './project/uc/connect-repo.uc';
import { CorrectWordsUcDef } from './project/uc/correct-words.uc';
import { CreateProjectUcDef } from './project/uc/create-project.uc';
import { DisconnectRepoUcDef } from './project/uc/disconnect-repo.uc';
import { FindProjectsByReposUcDef } from './project/uc/find-projects-by-repos.uc';
import {
  ExternalGetProjectUcDef,
  GetProjectUcDef,
} from './project/uc/get-project.uc';
import {
  ExternalGetProjectHistoryUcDef,
  GetProjectHistoryUcDef,
} from './project/uc/get-project-history.uc';
import { ListOpenProjectsUcDef } from './project/uc/list-open-projects.uc';
import {
  ExternalListProjectsUcDef,
  ListProjectsUcDef,
} from './project/uc/list-projects.uc';
import { MoveStageDueUcDef } from './project/uc/move-stage-due.uc';
import { RemoveStageUcDef } from './project/uc/remove-stage.uc';
import { ReturnStageUcDef } from './project/uc/return-stage.uc';
import { SplitStageUcDef } from './project/uc/split-stage.uc';
import { StartStageUcDef } from './project/uc/start-stage.uc';
import { StopProjectUcDef } from './project/uc/stop-project.uc';
import { SubmitStageUcDef } from './project/uc/submit-stage.uc';
// gen:defs:imports

export const ProjectsModuleDef = ModuleDef.define({
  name: 'projects',
  label: 'Проекты',
  description:
    'Проекты компании, их стадии и приёмка с историей, которую нельзя подчистить. Кто руководит и кто член компании, спрашивает у «Полиса»; состава людей не хранит.',
  dependsOn: [
    UserModuleDef,
    PolisModuleDef,
    // gen:defs:dependsOn
  ],
  aggregates: [
    ProjectArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    CreateProjectUcDef,
    ChangeProjectUcDef,
    AssignManagerUcDef,
    ConnectRepoUcDef,
    DisconnectRepoUcDef,
    CompleteProjectUcDef,
    StopProjectUcDef,
    AddStageUcDef,
    StartStageUcDef,
    SubmitStageUcDef,
    AcceptStageUcDef,
    ReturnStageUcDef,
    ChangeStageUcDef,
    MoveStageDueUcDef,
    SplitStageUcDef,
    RemoveStageUcDef,
    CorrectWordsUcDef,
    ListProjectsUcDef,
    GetProjectUcDef,
    GetProjectHistoryUcDef,
    FindProjectsByReposUcDef,
    ListOpenProjectsUcDef,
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
export const ExternalProjectsModuleDef = ModuleDef.define({
  name: ProjectsModuleDef.name,
  label: 'Проекты (open-polis)',
  description:
    'Проекты компании, их стадии, приёмка и история — для чтения. Всё заведённое сейчас — цели: ими управляет руководитель компании. Проект как автономная команда появится позже новыми необязательными полями. Заводят и ведут их в open-polis.',
  external: true,
  dependsOn: [ExternalPolisModuleDef],
  aggregates: [ProjectArDef],
  useCases: [
    ExternalGetProjectUcDef,
    ExternalListProjectsUcDef,
    ExternalGetProjectHistoryUcDef,
  ],
  reactions: [],
  jobs: [],
});
