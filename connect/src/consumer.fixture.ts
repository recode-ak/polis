import { GuestCaller, type Identified } from 'dmg-core';
import { ApiApp, type AppMode } from 'dmg-core/app';
import { testAppContext, testTrace } from 'dmg-core/testing';
import { labor, type OpenPolisSource, polis, projects } from './index';
import {
  GetProjectWorkUcDef,
  GetWorkUcDef,
  LaborModuleDef,
  ListWorkUcDef,
} from './labor';
import {
  GetPolisHistoryUcDef,
  GetPolisUcDef,
  ListPolisesUcDef,
  PolisModuleDef,
} from './polis';
import {
  GetProjectHistoryUcDef,
  GetProjectUcDef,
  ListProjectsUcDef,
  ProjectsModuleDef,
} from './projects';

const guest = new GuestCaller<Identified>();

/** Приложение-потребитель: спрашивает компанию гостем, как бот. */
export function consumer(source: OpenPolisSource, mode: AppMode = 'test') {
  const { app, logs, oplog, setNow } = testAppContext({ mode });
  const api = new ApiApp<Identified>(app, [
    polis(source),
    projects(source),
    labor(source),
  ]);
  return {
    logs,
    operations: oplog.records,
    setNow,
    polis: (input: { polisId: string } | { name: string }) =>
      api.dispatch(
        PolisModuleDef,
        GetPolisUcDef.command(input),
        guest,
        testTrace(),
      ),
    history: (polisId: string) =>
      api.dispatch(
        PolisModuleDef,
        GetPolisHistoryUcDef.command({ polisId }),
        guest,
        testTrace(),
      ),
    list: () =>
      api.dispatch(
        PolisModuleDef,
        ListPolisesUcDef.command({}),
        guest,
        testTrace(),
      ),
    project: (projectId: string) =>
      api.dispatch(
        ProjectsModuleDef,
        GetProjectUcDef.command({ projectId }),
        guest,
        testTrace(),
      ),
    projects: (polisId: string) =>
      api.dispatch(
        ProjectsModuleDef,
        ListProjectsUcDef.command({ polisId }),
        guest,
        testTrace(),
      ),
    projectHistory: (projectId: string) =>
      api.dispatch(
        ProjectsModuleDef,
        GetProjectHistoryUcDef.command({ projectId }),
        guest,
        testTrace(),
      ),
    projectWork: (projectId: string) =>
      api.dispatch(
        LaborModuleDef,
        GetProjectWorkUcDef.command({ projectId }),
        guest,
        testTrace(),
      ),
    works: (projectId: string) =>
      api.dispatch(
        LaborModuleDef,
        ListWorkUcDef.command({ projectId }),
        guest,
        testTrace(),
      ),
    work: (workId: string) =>
      api.dispatch(
        LaborModuleDef,
        GetWorkUcDef.command({ workId }),
        guest,
        testTrace(),
      ),
  };
}
