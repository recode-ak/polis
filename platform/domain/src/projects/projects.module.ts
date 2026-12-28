import { ModuleDef } from 'dmg-core';
import { ExternalPolisModuleDef, PolisModuleDef } from '../polis/contract';
import { UserModuleDef } from '../user/contract';
import { ProjectArDef } from './project/project.ar';
import {
  AcceptGoalUcDef,
  ExternalAcceptGoalUcDef,
} from './project/uc/accept-goal.uc';
import {
  AcceptStageUcDef,
  ExternalAcceptStageUcDef,
} from './project/uc/accept-stage.uc';
import { AddGoalUcDef, ExternalAddGoalUcDef } from './project/uc/add-goal.uc';
import {
  AddStageUcDef,
  ExternalAddStageUcDef,
} from './project/uc/add-stage.uc';
import {
  AssignAcceptorUcDef,
  ExternalAssignAcceptorUcDef,
} from './project/uc/assign-acceptor.uc';
import {
  AssignManagerUcDef,
  ExternalAssignManagerUcDef,
} from './project/uc/assign-manager.uc';
import {
  CancelProjectUcDef,
  ExternalCancelProjectUcDef,
} from './project/uc/cancel-project.uc';
import {
  ChangePolisKindUcDef,
  ExternalChangePolisKindUcDef,
} from './project/uc/change-polis-kind.uc';
import {
  ChangeProjectUcDef,
  ExternalChangeProjectUcDef,
} from './project/uc/change-project.uc';
import {
  ChangeStageUcDef,
  ExternalChangeStageUcDef,
} from './project/uc/change-stage.uc';
import {
  CompleteProjectUcDef,
  ExternalCompleteProjectUcDef,
} from './project/uc/complete-project.uc';
import { CorrectWordsUcDef } from './project/uc/correct-words.uc';
import {
  CreateProjectUcDef,
  ExternalCreateProjectUcDef,
} from './project/uc/create-project.uc';
import {
  ExternalGetCurrentUcDef,
  GetCurrentUcDef,
} from './project/uc/get-current.uc';
import {
  ExternalGetProjectUcDef,
  GetProjectUcDef,
} from './project/uc/get-project.uc';
import {
  ExternalGiveOwnPolisUcDef,
  GiveOwnPolisUcDef,
} from './project/uc/give-own-polis.uc';
import {
  ExternalImportGoalUcDef,
  ImportGoalUcDef,
} from './project/uc/import-goal.uc';
import {
  ExternalListAwaitingGoalsUcDef,
  ListAwaitingGoalsUcDef,
} from './project/uc/list-awaiting-goals.uc';
import { ListDealsUcDef } from './project/uc/list-deals.uc';
import {
  ExternalListNestedGoalsUcDef,
  ListNestedGoalsUcDef,
} from './project/uc/list-nested-goals.uc';
import { ListOpenProjectsUcDef } from './project/uc/list-open-projects.uc';
import {
  ExternalListProjectsUcDef,
  ListProjectsUcDef,
} from './project/uc/list-projects.uc';
import {
  ExternalMoveProjectUcDef,
  MoveProjectUcDef,
} from './project/uc/move-project.uc';
import {
  ExternalMoveStageDueUcDef,
  MoveStageDueUcDef,
} from './project/uc/move-stage-due.uc';
import {
  ExternalRemoveStageUcDef,
  RemoveStageUcDef,
} from './project/uc/remove-stage.uc';
import {
  ExternalReturnGoalUcDef,
  ReturnGoalUcDef,
} from './project/uc/return-goal.uc';
import {
  ExternalReturnStageUcDef,
  ReturnStageUcDef,
} from './project/uc/return-stage.uc';
import {
  ExternalSplitStageUcDef,
  SplitStageUcDef,
} from './project/uc/split-stage.uc';
import {
  ExternalStartGoalUcDef,
  StartGoalUcDef,
} from './project/uc/start-goal.uc';
import {
  ExternalStartStageUcDef,
  StartStageUcDef,
} from './project/uc/start-stage.uc';
import {
  ExternalStopProjectUcDef,
  StopProjectUcDef,
} from './project/uc/stop-project.uc';
import {
  ExternalSubmitGoalUcDef,
  SubmitGoalUcDef,
} from './project/uc/submit-goal.uc';
import {
  ExternalSubmitStageUcDef,
  SubmitStageUcDef,
} from './project/uc/submit-stage.uc';
import { TransferProjectUcDef } from './project/uc/transfer-project.uc';
import { TaskArDef } from './task/task.ar';
import {
  AssignTaskUcDef,
  ExternalAssignTaskUcDef,
} from './task/uc/assign-task.uc';
import {
  CancelTaskUcDef,
  ExternalCancelTaskUcDef,
} from './task/uc/cancel-task.uc';
import {
  ChangeTaskUcDef,
  ExternalChangeTaskUcDef,
} from './task/uc/change-task.uc';
import {
  CloseAppTaskUcDef,
  ExternalCloseAppTaskUcDef,
} from './task/uc/close-app-task.uc';
import {
  CompleteTaskUcDef,
  ExternalCompleteTaskUcDef,
} from './task/uc/complete-task.uc';
import {
  CreateTaskUcDef,
  ExternalCreateTaskUcDef,
} from './task/uc/create-task.uc';
import {
  DeclineTaskUcDef,
  ExternalDeclineTaskUcDef,
} from './task/uc/decline-task.uc';
import {
  EraseTaskWordsUcDef,
  ExternalEraseTaskWordsUcDef,
} from './task/uc/erase-task-words.uc';
import { ExternalGetTaskUcDef, GetTaskUcDef } from './task/uc/get-task.uc';
import {
  ExternalListAppTasksUcDef,
  ListAppTasksUcDef,
} from './task/uc/list-app-tasks.uc';
import {
  ExternalListAuthoredTasksUcDef,
  ListAuthoredTasksUcDef,
} from './task/uc/list-authored-tasks.uc';
import { ListDoneTasksUcDef } from './task/uc/list-done-tasks.uc';
import {
  ExternalListPersonTasksUcDef,
  ListPersonTasksUcDef,
} from './task/uc/list-person-tasks.uc';
import {
  ExternalListTasksUcDef,
  ListTasksUcDef,
} from './task/uc/list-tasks.uc';
import { ExternalMoveTaskUcDef, MoveTaskUcDef } from './task/uc/move-task.uc';
import {
  ExternalOpenAppTaskUcDef,
  OpenAppTaskUcDef,
} from './task/uc/open-app-task.uc';
import {
  ExternalSayTaskWordsUcDef,
  SayTaskWordsUcDef,
} from './task/uc/say-task-words.uc';
import {
  ExternalSyncAppTasksUcDef,
  SyncAppTasksUcDef,
} from './task/uc/sync-app-tasks.uc';
import { ExternalTakeTaskUcDef, TakeTaskUcDef } from './task/uc/take-task.uc';
import {
  ExternalTurnIntoGoalUcDef,
  TurnIntoGoalUcDef,
} from './task/uc/turn-into-goal.uc';
// gen:defs:imports

export const ProjectsModuleDef = ModuleDef.define({
  name: 'projects',
  label: 'Проекты',
  description:
    'Проекты компании, их стадии и приёмка; цели и задачи людям в «Текущих» полиса, задачи — и в целях. Каждая перемена остаётся событием, которое нельзя подчистить: прочесть их — в «Истории». Кто организатор и кто член компании, спрашивает у «Полиса»; состава людей не хранит.',
  dependsOn: [
    UserModuleDef,
    PolisModuleDef,
    // gen:defs:dependsOn
  ],
  aggregates: [
    ProjectArDef,
    TaskArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    CreateProjectUcDef,
    ChangeProjectUcDef,
    AssignManagerUcDef,
    AssignAcceptorUcDef,
    GiveOwnPolisUcDef,
    ChangePolisKindUcDef,
    TransferProjectUcDef,
    CompleteProjectUcDef,
    StopProjectUcDef,
    CancelProjectUcDef,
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
    ListOpenProjectsUcDef,
    ListDealsUcDef,
    CreateTaskUcDef,
    MoveTaskUcDef,
    ChangeTaskUcDef,
    AssignTaskUcDef,
    TakeTaskUcDef,
    CompleteTaskUcDef,
    SayTaskWordsUcDef,
    EraseTaskWordsUcDef,
    DeclineTaskUcDef,
    CancelTaskUcDef,
    OpenAppTaskUcDef,
    CloseAppTaskUcDef,
    SyncAppTasksUcDef,
    GetTaskUcDef,
    ListTasksUcDef,
    ListPersonTasksUcDef,
    ListAuthoredTasksUcDef,
    ListAppTasksUcDef,
    ListDoneTasksUcDef,
    MoveProjectUcDef,
    GetCurrentUcDef,
    TurnIntoGoalUcDef,
    ImportGoalUcDef,
    AddGoalUcDef,
    StartGoalUcDef,
    SubmitGoalUcDef,
    AcceptGoalUcDef,
    ReturnGoalUcDef,
    ListNestedGoalsUcDef,
    ListAwaitingGoalsUcDef,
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
 * Договор модуля для других приложений: чтения и действия. Подпись называет
 * продукт — граф приложения пишет лишь «внешний модуль».
 */
export const ExternalProjectsModuleDef = ModuleDef.define({
  name: ProjectsModuleDef.name,
  label: 'Проекты (open-polis)',
  description:
    'Проекты компании, их стадии и приёмка: прочитать и изменить от имени человека, право проверяет open-polis. Дело с `ownPolisId` — проект: им управляют организаторы его полиса. Без него — цель: ею управляют организаторы полиса, где она стоит, свою правит и её руководитель; дали ей свой полис — она проект. Стоит цель в «Делах» полиса или в «Текущих» — перемещает организатор. Назван принимающий — принимает, возвращает и закрывает выполненным только он. Задача — поручение человеку в «Текущих» полиса или в его цели: ставит её любой член — исполнителю или списку, из которого берут сами; выполняет исполнитель или отмечает организатор; правит, поручает другим, перемещает и отменяет автор или организатор; целью в «Текущих» её делает организатор. Задачу приложения открывает, меняет и закрывает само приложение, которое ведёт полис, без человека; люди её видят, а дело делают в нём.',
  external: true,
  dependsOn: [ExternalPolisModuleDef],
  aggregates: [ProjectArDef, TaskArDef],
  useCases: [
    ExternalCreateProjectUcDef,
    ExternalChangeProjectUcDef,
    ExternalAssignManagerUcDef,
    ExternalAssignAcceptorUcDef,
    ExternalGiveOwnPolisUcDef,
    ExternalChangePolisKindUcDef,
    ExternalCompleteProjectUcDef,
    ExternalStopProjectUcDef,
    ExternalCancelProjectUcDef,
    ExternalAddStageUcDef,
    ExternalStartStageUcDef,
    ExternalSubmitStageUcDef,
    ExternalAcceptStageUcDef,
    ExternalReturnStageUcDef,
    ExternalChangeStageUcDef,
    ExternalMoveStageDueUcDef,
    ExternalSplitStageUcDef,
    ExternalRemoveStageUcDef,
    CorrectWordsUcDef,
    ExternalGetProjectUcDef,
    ExternalListProjectsUcDef,
    ExternalCreateTaskUcDef,
    ExternalMoveTaskUcDef,
    ExternalChangeTaskUcDef,
    ExternalAssignTaskUcDef,
    ExternalTakeTaskUcDef,
    ExternalCompleteTaskUcDef,
    ExternalSayTaskWordsUcDef,
    ExternalEraseTaskWordsUcDef,
    ExternalDeclineTaskUcDef,
    ExternalCancelTaskUcDef,
    ExternalOpenAppTaskUcDef,
    ExternalCloseAppTaskUcDef,
    ExternalSyncAppTasksUcDef,
    ExternalGetTaskUcDef,
    ExternalListTasksUcDef,
    ExternalListPersonTasksUcDef,
    ExternalListAuthoredTasksUcDef,
    ExternalListAppTasksUcDef,
    ExternalMoveProjectUcDef,
    ExternalGetCurrentUcDef,
    ExternalTurnIntoGoalUcDef,
    ExternalImportGoalUcDef,
    ExternalAddGoalUcDef,
    ExternalStartGoalUcDef,
    ExternalSubmitGoalUcDef,
    ExternalAcceptGoalUcDef,
    ExternalReturnGoalUcDef,
    ExternalListNestedGoalsUcDef,
    ExternalListAwaitingGoalsUcDef,
  ],
  reactions: [],
  jobs: [],
});
