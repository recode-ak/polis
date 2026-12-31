import {
  type AnyUseCaseDef,
  type Caller,
  GuestCaller,
  type Identified,
  ok,
  SystemCaller,
  UserCaller,
} from 'dmg-core';
import { ApiApp, type AppMode } from 'dmg-core/app';
import { testAppContext, testTrace } from 'dmg-core/testing';
import { AppsModuleDef, ListAppsUcDef } from './apps';
import { createDeskModule, DeskModuleDef, PassUcDef } from './desk.fixture';
import { GetHistoryUcDef, HistoryModuleDef } from './history';
import {
  activities,
  apps,
  history,
  labor,
  type OpenPolisSource,
  polis,
  projects,
  questionnaires,
  reports,
  type ServiceSource,
} from './index';
import {
  GetProjectWorkUcDef,
  GetWorkUcDef,
  LaborModuleDef,
  ListWorkUcDef,
} from './labor';
import { GetPolisUcDef, ListPolisesUcDef, PolisModuleDef } from './polis';
import {
  GetProjectUcDef,
  ListProjectsUcDef,
  ProjectsModuleDef,
} from './projects';

const guest = new GuestCaller<Identified>();
/** Приложение действует само: человека за вызовом нет. */
const nobody = new SystemCaller<Identified>({
  ...{ module: 'desk', kind: 'job', name: 'endSilent' },
});

/**
 * Приложение-потребитель: спрашивает компанию гостем, как бот; действует —
 * напрямую и своей операцией.
 */
export function consumer(source: OpenPolisSource, mode: AppMode = 'test') {
  const { app, logs, oplog, published, setNow } = testAppContext({ mode });
  const api = new ApiApp<Identified>(app, [
    polis(source),
    projects(source),
    labor(source),
    reports(source),
    questionnaires(source),
    // В памяти операций ещё нет: зовут их только на живом сервисе.
    activities(source as ServiceSource),
    history(source),
    apps(source),
    { def: DeskModuleDef, create: createDeskModule },
  ]);
  const by = (uuid?: string): Caller<Identified> =>
    uuid === undefined ? guest : new UserCaller({ uuid });
  return {
    logs,
    operations: oplog.records,
    /** Что дошло до шины приложения. */
    published,
    setNow,
    /** Операция по имени — от человека напрямую; `uuid` не назван — гость. */
    ask: (
      module: string,
      uc: string,
      input: object,
      uuid?: string,
      trace = testTrace(),
    ) =>
      api.dispatchByName<AnyUseCaseDef>(
        module,
        { uc, input } as never,
        by(uuid),
        trace,
      ),
    /** Операция по имени — от самого приложения, без человека. */
    alone: (module: string, uc: string, input: object) =>
      api.dispatchByName<AnyUseCaseDef>(
        module,
        { uc, input } as never,
        nobody,
        testTrace(),
      ),
    /** То же — из операции приложения, которую позвал этот человек. */
    pass: async (module: string, uc: string, input: object, uuid?: string) => {
      const command = PassUcDef.command(JSON.stringify({ module, uc, input }));
      const res = await api.dispatch(
        DeskModuleDef,
        command,
        by(uuid),
        testTrace(),
      );
      return res.ok ? ok(JSON.parse(res.value) as unknown) : res;
    },
    polis: (input: { polisId: string } | { name: string }) =>
      api.dispatch(
        PolisModuleDef,
        GetPolisUcDef.command(input),
        guest,
        testTrace(),
      ),
    /** История компании, проекта или задачи. */
    history: (objectId: string) =>
      api.dispatch(
        HistoryModuleDef,
        GetHistoryUcDef.command({ objectId }),
        guest,
        testTrace(),
      ),
    /** Какие приложения знает polis. */
    apps: () =>
      api.dispatch(
        AppsModuleDef,
        ListAppsUcDef.command({}),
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
