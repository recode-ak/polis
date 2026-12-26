import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { EventFile } from '@polis/be-app';
import { createAppsModule } from '@polis/be-apps';
import {
  createArtifactsModule,
  type LanguageModel,
  MemoryOpenTurns,
  OpenAiModel,
  SessionSqliteRepo,
  sessionReaders,
} from '@polis/be-artifacts';
import { createHistoryModule } from '@polis/be-history';
import { createLaborModule, WorkSqliteRepo } from '@polis/be-labor';
import { createPolisModule, PolisJsonRepo } from '@polis/be-polis';
import { createProjectsModule, ProjectJsonRepo } from '@polis/be-projects';
import { AppsModuleDef } from '@polis/domain/apps/contract';
import {
  ArtifactsModuleDef,
  ParseQuietSessionsJobDef,
} from '@polis/domain/artifacts/contract';
import { HistoryModuleDef } from '@polis/domain/history/contract';
import { LaborModuleDef, RecordWorkJobDef } from '@polis/domain/labor/contract';
import { PolisModuleDef } from '@polis/domain/polis/contract';
import { ProjectsModuleDef } from '@polis/domain/projects/contract';
import type { AppUser } from '@polis/kernel';
import {
  type AnyModuleDef,
  type AnyUseCaseDef,
  type Caller,
  type Command,
  type DomainError,
  err,
  type OutputOf,
  type Result,
  Trace,
  type UseCaseErrorOf,
} from 'dmg-core';
import {
  ApiApp,
  type AppContext,
  ConsoleLogger,
  type EventBus,
  InProcEventBus,
  InProcInbox,
  InProcJobScheduler,
  InProcOutbox,
  InProcReplayStore,
  JsonlOperationLog,
  type ModuleFactory,
  type Outbox,
  systemClock,
} from 'dmg-core/app';
import { users } from 'open-users/connect';
import type { AppEnv, AppPorts, CallerResolver } from './app.types';
import { AppCallerResolver } from './app-caller-resolver';
import { type DataBusy, DataErrors, DataLock } from './data-lock';
import { loggableInput } from './secret-input';

// gen:imports

/** Модели нет: заданий тогда не запускают, поэтому её и не спросят. */
const NO_MODEL: LanguageModel = {
  name: '',
  askJson: async () => err('модель не названа'),
};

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
  private readonly context: AppContext;
  /** Операции по адресу `<module>.<operation>`. */
  private readonly operations: ReadonlyMap<string, AnyUseCaseDef>;

  constructor(
    private readonly env: AppEnv,
    ports: AppPorts = {},
  ) {
    this.lock = new DataLock(env.dataDir);
    this.polisFile = join(env.dataDir, 'polis.polis.json');
    this.polisRepo = new PolisJsonRepo(this.polisFile);
    const events = new EventFile(join(env.dataDir, 'events.json'));
    const context = App.context(env, ports, events);
    this.context = context;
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
            records: events,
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
            records: events,
            // gen:repos:projects
          }),
      },
      {
        def: ArtifactsModuleDef,
        create: (deps) =>
          createArtifactsModule({
            ...deps,
            sessionRepo: new SessionSqliteRepo(
              join(env.dataDir, 'artifacts.db'),
            ),
            readers: sessionReaders,
            openTurns: new MemoryOpenTurns(),
            model: env.model ? new OpenAiModel(env.model) : NO_MODEL,
            // gen:repos:artifacts
          }),
      },
      {
        def: LaborModuleDef,
        create: (deps) =>
          createLaborModule({
            ...deps,
            workRepo: new WorkSqliteRepo(join(env.dataDir, 'labor.db')),
            // gen:repos:labor
          }),
      },
      {
        def: HistoryModuleDef,
        create: (deps) =>
          createHistoryModule({
            ...deps,
            records: events,
            // gen:repos:history
          }),
      },
      {
        def: AppsModuleDef,
        create: createAppsModule,
      },
      // gen:modules
    ];
    this.api = new ApiApp(context, modules);
    this.operations = new Map(
      modules.flatMap(({ def }) =>
        def.useCases.map((uc) => [`${def.name}.${uc.name}`, uc] as const),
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
   * ней. Вход с `F.secret` прежде очищается от того, что метка не прячет.
   */
  dispatchByName<D extends AnyUseCaseDef = AnyUseCaseDef>(
    module: string,
    command: Command<D>,
    caller: Caller<AppUser>,
    trace: Trace,
  ): Promise<Result<OutputOf<D>, UseCaseErrorOf<D> | DataBusy>> {
    const def = this.operations.get(`${module}.${command.uc}`);
    const input = def ? loggableInput(def, command.input) : command.input;
    const known = { ...command, input } as Command<D>;
    const run = () => this.api.dispatchByName(module, known, caller, trace);
    // Чтение данных не меняет.
    if (def?.type !== 'command') return run();
    return this.locked(`${module}.${command.uc}`, run);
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

  /** Названа ли модель разбора; нет — заданий не запускают. */
  get hasModel(): boolean {
    return this.env.model !== undefined;
  }

  /**
   * Запускает задания по расписанию; возвращает остановку. Разбор и запись —
   * в разных планировщиках: прогоны одного идут по очереди, и запись ждала бы
   * модель. Замок каталога заданиям не нужен (D-PL-30). Остановка ждёт только
   * запись: модель отвечает до минуты, а прерванный вызов повторит следующий
   * запуск — кусок так и ждёт.
   */
  startJobs(): () => Promise<void> {
    const [parsing, recording] = [
      this.scheduler(ArtifactsModuleDef),
      this.scheduler(LaborModuleDef),
    ];
    parsing.start();
    recording.start();
    return () => {
      void parsing.stop();
      return recording.stop();
    };
  }

  /** Задания по одному разу, по порядку: разобрать, затем записать. */
  async runJobs() {
    const parse = ParseQuietSessionsJobDef;
    const record = RecordWorkJobDef;
    return {
      [parse.name]: await this.api.runJob(
        ArtifactsModuleDef,
        parse,
        Trace.forJob(parse),
      ),
      [record.name]: await this.api.runJob(
        LaborModuleDef,
        record,
        Trace.forJob(record),
      ),
    };
  }

  /** Не дождалось — строка в логе: звать мог и не человек (D-PL-31). */
  private async locked<T, E extends DomainError>(
    action: string,
    run: () => Promise<Result<T, E>>,
  ): Promise<Result<T, E | DataBusy>> {
    const since = performance.now();
    const res = await this.lock.run(run);
    if (!res.ok && res.error.code === DataErrors.BUSY.code) {
      const waitedMs = Math.round(performance.now() - since);
      const { logger } = this.context;
      logger.warn(action, 'Данные заняты: действие не исполнялось', {
        waitedMs,
      });
    }
    return res;
  }

  private scheduler(module: AnyModuleDef): InProcJobScheduler {
    const { clock, logger } = this.context;
    return new InProcJobScheduler({
      api: this.api,
      modules: [module],
      clock,
      logger,
    });
  }

  /** Событие сначала в файл, затем в шину: реакция найдёт его записанным. */
  private static outbox(events: EventFile, bus: EventBus): Outbox {
    const reactions = new InProcOutbox(bus);
    return {
      put: async (envelopes) => {
        await events.put(envelopes);
        await reactions.put(envelopes);
      },
    };
  }

  private static context(
    env: AppEnv,
    ports: AppPorts,
    events: EventFile,
  ): AppContext {
    const logger = ports.logger ?? new ConsoleLogger();
    const bus = ports.bus ?? new InProcEventBus(logger);
    const clock = ports.clock ?? systemClock;
    return {
      bus,
      outbox: App.outbox(events, bus),
      inbox: new InProcInbox(),
      replay: new InProcReplayStore({ clock }),
      clock,
      logger,
      mode: env.mode,
      oplog: new JsonlOperationLog(join(env.dataDir, 'oplog')),
    };
  }
}
