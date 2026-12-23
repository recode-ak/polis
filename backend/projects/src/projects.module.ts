import { ProjectsModuleDef } from '@polis/domain/projects';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import type { ProjectRepo } from './project/project.repo';
import { AcceptStageUc } from './project/uc/accept-stage.uc';
import { AddStageUc } from './project/uc/add-stage.uc';
import { CreateProjectUc } from './project/uc/create-project.uc';
import { GetProjectUc } from './project/uc/get-project.uc';
import { StartStageUc } from './project/uc/start-stage.uc';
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
    addStage: AddStageUc,
    startStage: StartStageUc,
    submitStage: SubmitStageUc,
    acceptStage: AcceptStageUc,
    getProject: GetProjectUc,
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
