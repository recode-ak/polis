import { join } from 'node:path';
import { createPolisModule, PolisJsonRepo } from '@polis/be-polis';
import { createProjectsModule, ProjectJsonRepo } from '@polis/be-projects';
import { createUsersModule, UserJsonRepo } from '@polis/be-users';
import { PolisModuleDef } from '@polis/domain/polis/contract';
import { ProjectsModuleDef } from '@polis/domain/projects/contract';
import { UsersModuleDef } from '@polis/domain/users/contract';
import type { AppUser } from '@polis/kernel';
import {
  ApiApp,
  type AppContext,
  ConsoleLogger,
  InProcEventBus,
  InProcInbox,
  InProcOutbox,
  InProcReplayStore,
  JsonlOperationLog,
  type ModuleFactory,
  systemClock,
} from 'dmg-core/app';
import type { AppEnv, AppPorts, CallerResolver } from './app.types';
import { AppCallerResolver } from './app-caller-resolver';
// gen:imports

/**
 * Приложение — корень сборки (D-50): по окружению строит контекст и модули
 * (раскладку фасадов по `dependsOn` делает `ApiApp`), отдаёт клиент `api`
 * и резолвер `callers`. Раннер передаёт окружение, строит `Trace` и
 * вызывает `start()`.
 */
export class App {
  readonly api: ApiApp<AppUser>;
  readonly callers: CallerResolver;

  constructor(env: AppEnv, ports: AppPorts = {}) {
    const context = App.context(env, ports);
    // Фабрики модулей — из входа пакета реализации @polis/be-<m> (backend/<m>/src/index.ts)
    // с замыканием на репозитории. Вставляет `dmg-core gen module`
    // (Def — и в состав `AppDef`, `gen.appDef`), репозитории — `gen aggregate`.
    const modules: ModuleFactory<AppUser>[] = [
      {
        def: UsersModuleDef,
        create: (deps) =>
          createUsersModule({
            ...deps,
            userRepo: new UserJsonRepo(join(env.dataDir, 'users.user.json')),
            // gen:repos:users
          }),
      },
      {
        def: PolisModuleDef,
        create: (deps) =>
          createPolisModule({
            ...deps,
            polisRepo: new PolisJsonRepo(join(env.dataDir, 'polis.polis.json')),
            // gen:repos:polis
          }),
      },
      {
        def: ProjectsModuleDef,
        create: (deps) =>
          createProjectsModule({
            ...deps,
            projectRepo: new ProjectJsonRepo(
              join(env.dataDir, 'projects.project.json'),
            ),
            // gen:repos:projects
          }),
      },
      // gen:modules
    ];
    this.api = new ApiApp(context, modules);
    this.callers = new AppCallerResolver();
  }

  /** Подписывает реакции всех модулей; возвращает остановку. */
  start(): () => void {
    return this.api.subscribe();
  }

  private static context(env: AppEnv, ports: AppPorts): AppContext {
    const logger = ports.logger ?? new ConsoleLogger();
    const bus = ports.bus ?? new InProcEventBus(logger);
    const clock = ports.clock ?? systemClock;
    return {
      bus,
      outbox: new InProcOutbox(bus),
      inbox: new InProcInbox(),
      replay: new InProcReplayStore({ clock }),
      clock,
      logger,
      mode: env.mode,
      oplog: new JsonlOperationLog(join(env.dataDir, 'oplog')),
    };
  }
}
