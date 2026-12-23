import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createPolisModule, PolisJsonRepo } from '@polis/be-polis';
import { createProjectsModule, ProjectJsonRepo } from '@polis/be-projects';
import { PolisModuleDef } from '@polis/domain/polis/contract';
import { ProjectsModuleDef } from '@polis/domain/projects/contract';
import type { AppUser } from '@polis/kernel';
import type {
  AnyUseCaseDef,
  Caller,
  Command,
  OutputOf,
  Result,
  Trace,
  UseCaseErrorOf,
} from 'dmg-core';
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
import { users } from 'open-users/connect';
import type { AppEnv, AppPorts, CallerResolver } from './app.types';
import { AppCallerResolver } from './app-caller-resolver';
import { type DataBusy, DataLock } from './data-lock';
// gen:imports

/**
 * Приложение — корень сборки (D-50): по окружению строит контекст и модули
 * (раскладку фасадов по `dependsOn` делает `ApiApp`), отдаёт резолвер
 * `callers` и единственный вход в операции — `dispatchByName`: действия идут
 * по одному на каталог данных (D-PL-29), поэтому `api` раннеру закрыт. Раннер
 * передаёт окружение, строит `Trace` и вызывает `start()`.
 */
export class App {
  readonly callers: CallerResolver;
  private readonly api: ApiApp<AppUser>;
  private readonly lock: DataLock;
  private readonly polisRepo: PolisJsonRepo;
  private readonly polisFile: string;
  /** Адреса действий: всё прочее данных не меняет. */
  private readonly actions: ReadonlySet<string>;

  constructor(
    private readonly env: AppEnv,
    ports: AppPorts = {},
  ) {
    this.lock = new DataLock(env.dataDir);
    this.polisFile = join(env.dataDir, 'polis.polis.json');
    this.polisRepo = new PolisJsonRepo(this.polisFile);
    const context = App.context(env, ports);
    // Фабрики модулей — из входа пакета реализации @polis/be-<m> (backend/<m>/src/index.ts)
    // с замыканием на репозитории. Вставляет `dmg-core gen module`
    // (Def — и в состав `AppDef`, `gen.appDef`), репозитории — `gen aggregate`.
    const modules: ModuleFactory<AppUser>[] = [
      users(env.users),
      {
        def: PolisModuleDef,
        create: (deps) =>
          createPolisModule({
            ...deps,
            polisRepo: this.polisRepo,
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
    this.actions = new Set(
      modules.flatMap(({ def }) =>
        def.useCases
          .filter(({ type }) => type === 'command')
          .map(({ name }) => `${def.name}.${name}`),
      ),
    );
    this.callers = new AppCallerResolver({
      api: this.api,
      logger: context.logger,
    });
  }

  /**
   * Команда модулю по имени. Чтение исполняется сразу: файлы заменяются
   * целиком. Действие — целиком под замком каталога, от чтения чужих имён до
   * записи; каталог занят слишком долго — `DATA_BUSY`. Реакция на событие
   * исполняется после ответа, то есть вне замка: появится пишущая — решать с
   * ней.
   */
  dispatchByName<D extends AnyUseCaseDef = AnyUseCaseDef>(
    module: string,
    command: Command<D>,
    caller: Caller<AppUser>,
    trace: Trace,
  ): Promise<Result<OutputOf<D>, UseCaseErrorOf<D> | DataBusy>> {
    const run = () => this.api.dispatchByName(module, command, caller, trace);
    return this.actions.has(`${module}.${command.uc}`)
      ? this.lock.run(run)
      : run();
  }

  /**
   * Сколько компаний в каталоге данных. Каталога нет или файл не читается —
   * исключение с путём: без него сервис отвечал бы «такой компании нет».
   */
  async checkData(): Promise<number> {
    const { dataDir } = this.env;
    if (!existsSync(dataDir))
      throw new Error(`Каталога данных нет: ${dataDir}`);
    try {
      return (await this.polisRepo.findAll()).length;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Файл компаний не читается: ${this.polisFile}: ${reason}`,
      );
    }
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
