import type { RecordLog } from '@polis/be-app';
import { ProjectsModuleDef } from '@polis/domain/projects';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import type { ProjectRepo } from './project/project.repo';
import { AcceptGoalUc } from './project/uc/accept-goal.uc';
import { AcceptStageUc } from './project/uc/accept-stage.uc';
import { AddGoalUc } from './project/uc/add-goal.uc';
import { AddStageUc } from './project/uc/add-stage.uc';
import { AssignAcceptorUc } from './project/uc/assign-acceptor.uc';
import { AssignManagerUc } from './project/uc/assign-manager.uc';
import { CancelProjectUc } from './project/uc/cancel-project.uc';
import { ChangePolisKindUc } from './project/uc/change-polis-kind.uc';
import { ChangeProjectUc } from './project/uc/change-project.uc';
import { ChangeStageUc } from './project/uc/change-stage.uc';
import { CompleteProjectUc } from './project/uc/complete-project.uc';
import { CorrectWordsUc } from './project/uc/correct-words.uc';
import { CreateProjectUc } from './project/uc/create-project.uc';
import { GetCurrentUc } from './project/uc/get-current.uc';
import { GetProjectUc } from './project/uc/get-project.uc';
import { GiveOwnPolisUc } from './project/uc/give-own-polis.uc';
import { ImportGoalUc } from './project/uc/import-goal.uc';
import { ListAwaitingGoalsUc } from './project/uc/list-awaiting-goals.uc';
import { ListDealsUc } from './project/uc/list-deals.uc';
import { ListNestedGoalsUc } from './project/uc/list-nested-goals.uc';
import { ListOpenProjectsUc } from './project/uc/list-open-projects.uc';
import { ListProjectsUc } from './project/uc/list-projects.uc';
import { MoveProjectUc } from './project/uc/move-project.uc';
import { MoveStageDueUc } from './project/uc/move-stage-due.uc';
import { RemoveStageUc } from './project/uc/remove-stage.uc';
import { ReturnGoalUc } from './project/uc/return-goal.uc';
import { ReturnStageUc } from './project/uc/return-stage.uc';
import { SplitStageUc } from './project/uc/split-stage.uc';
import { StartGoalUc } from './project/uc/start-goal.uc';
import { StartStageUc } from './project/uc/start-stage.uc';
import { StopProjectUc } from './project/uc/stop-project.uc';
import { SubmitGoalUc } from './project/uc/submit-goal.uc';
import { SubmitStageUc } from './project/uc/submit-stage.uc';
import { TransferProjectUc } from './project/uc/transfer-project.uc';
import type { TaskRepo } from './task/task.repo';
import { AssignTaskUc } from './task/uc/assign-task.uc';
import { CancelTaskUc } from './task/uc/cancel-task.uc';
import { ChangeTaskUc } from './task/uc/change-task.uc';
import { CloseAppTaskUc } from './task/uc/close-app-task.uc';
import { CompleteTaskUc } from './task/uc/complete-task.uc';
import { CreateTaskUc } from './task/uc/create-task.uc';
import { DeclineTaskUc } from './task/uc/decline-task.uc';
import { EraseTaskWordsUc } from './task/uc/erase-task-words.uc';
import { GetTaskUc } from './task/uc/get-task.uc';
import { ListAppTasksUc } from './task/uc/list-app-tasks.uc';
import { ListAuthoredTasksUc } from './task/uc/list-authored-tasks.uc';
import { ListDoneTasksUc } from './task/uc/list-done-tasks.uc';
import { ListPersonTasksUc } from './task/uc/list-person-tasks.uc';
import { ListTasksUc } from './task/uc/list-tasks.uc';
import { MoveTaskUc } from './task/uc/move-task.uc';
import { OpenAppTaskUc } from './task/uc/open-app-task.uc';
import { SayTaskWordsUc } from './task/uc/say-task-words.uc';
import { SyncAppTasksUc } from './task/uc/sync-app-tasks.uc';
import { TakeTaskUc } from './task/uc/take-task.uc';
import { TurnIntoGoalUc } from './task/uc/turn-into-goal.uc';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`), репозитории и события. */
export type ProjectsDeps = ModuleDeps & {
  readonly projectRepo: ProjectRepo;
  readonly records: RecordLog;
  readonly taskRepo: TaskRepo;
  // gen:deps
};

/** Карта «Def → класс» модуля projects (API-05). */
export const projectsMap = {
  useCases: {
    createProject: CreateProjectUc,
    changeProject: ChangeProjectUc,
    assignManager: AssignManagerUc,
    assignAcceptor: AssignAcceptorUc,
    giveOwnPolis: GiveOwnPolisUc,
    changePolisKind: ChangePolisKindUc,
    transferProject: TransferProjectUc,
    completeProject: CompleteProjectUc,
    stopProject: StopProjectUc,
    cancelProject: CancelProjectUc,
    addStage: AddStageUc,
    startStage: StartStageUc,
    submitStage: SubmitStageUc,
    acceptStage: AcceptStageUc,
    returnStage: ReturnStageUc,
    changeStage: ChangeStageUc,
    moveStageDue: MoveStageDueUc,
    splitStage: SplitStageUc,
    removeStage: RemoveStageUc,
    correctWords: CorrectWordsUc,
    listProjects: ListProjectsUc,
    getProject: GetProjectUc,
    listOpenProjects: ListOpenProjectsUc,
    listDeals: ListDealsUc,
    createTask: CreateTaskUc,
    moveTask: MoveTaskUc,
    changeTask: ChangeTaskUc,
    assignTask: AssignTaskUc,
    takeTask: TakeTaskUc,
    completeTask: CompleteTaskUc,
    sayTaskWords: SayTaskWordsUc,
    eraseTaskWords: EraseTaskWordsUc,
    declineTask: DeclineTaskUc,
    cancelTask: CancelTaskUc,
    openAppTask: OpenAppTaskUc,
    closeAppTask: CloseAppTaskUc,
    syncAppTasks: SyncAppTasksUc,
    getTask: GetTaskUc,
    listTasks: ListTasksUc,
    listPersonTasks: ListPersonTasksUc,
    listAuthoredTasks: ListAuthoredTasksUc,
    listAppTasks: ListAppTasksUc,
    listDoneTasks: ListDoneTasksUc,
    moveProject: MoveProjectUc,
    getCurrent: GetCurrentUc,
    turnIntoGoal: TurnIntoGoalUc,
    importGoal: ImportGoalUc,
    addGoal: AddGoalUc,
    startGoal: StartGoalUc,
    submitGoal: SubmitGoalUc,
    acceptGoal: AcceptGoalUc,
    returnGoal: ReturnGoalUc,
    listNestedGoals: ListNestedGoalsUc,
    listAwaitingGoals: ListAwaitingGoalsUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
    // gen:defs:jobs
  },
} satisfies ModuleMap<typeof ProjectsModuleDef, ProjectsDeps, Identified>;

/** Модуль projects с зависимостями — для сборки приложения. */
export function createProjectsModule(deps: ProjectsDeps) {
  return new ModuleFromDef<typeof ProjectsModuleDef, ProjectsDeps, Identified>(
    ProjectsModuleDef,
    projectsMap,
    deps,
  );
}
