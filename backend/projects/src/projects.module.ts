import { ProjectsModuleDef } from '@polis/domain/projects';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import type { ProjectRepo } from './project/project.repo';
import { AcceptStageUc } from './project/uc/accept-stage.uc';
import { AddStageUc } from './project/uc/add-stage.uc';
import { AssignManagerUc } from './project/uc/assign-manager.uc';
import { ChangeProjectUc } from './project/uc/change-project.uc';
import { ChangeStageUc } from './project/uc/change-stage.uc';
import { CompleteProjectUc } from './project/uc/complete-project.uc';
import { ConnectRepoUc } from './project/uc/connect-repo.uc';
import { CorrectWordsUc } from './project/uc/correct-words.uc';
import { CreateProjectUc } from './project/uc/create-project.uc';
import { DisconnectRepoUc } from './project/uc/disconnect-repo.uc';
import { FindProjectsByReposUc } from './project/uc/find-projects-by-repos.uc';
import { GetProjectUc } from './project/uc/get-project.uc';
import { GetProjectHistoryUc } from './project/uc/get-project-history.uc';
import { ListOpenProjectsUc } from './project/uc/list-open-projects.uc';
import { ListProjectsUc } from './project/uc/list-projects.uc';
import { MoveStageDueUc } from './project/uc/move-stage-due.uc';
import { RemoveStageUc } from './project/uc/remove-stage.uc';
import { ReturnStageUc } from './project/uc/return-stage.uc';
import { SplitStageUc } from './project/uc/split-stage.uc';
import { StartStageUc } from './project/uc/start-stage.uc';
import { StopProjectUc } from './project/uc/stop-project.uc';
import { SubmitStageUc } from './project/uc/submit-stage.uc';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`) + репозитории. */
export type ProjectsDeps = ModuleDeps & {
  readonly projectRepo: ProjectRepo;
  // gen:deps
};

/** Карта «Def → класс» модуля projects (API-05). */
export const projectsMap = {
  useCases: {
    createProject: CreateProjectUc,
    changeProject: ChangeProjectUc,
    assignManager: AssignManagerUc,
    connectRepo: ConnectRepoUc,
    disconnectRepo: DisconnectRepoUc,
    completeProject: CompleteProjectUc,
    stopProject: StopProjectUc,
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
    getProjectHistory: GetProjectHistoryUc,
    findProjectsByRepos: FindProjectsByReposUc,
    listOpenProjects: ListOpenProjectsUc,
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
