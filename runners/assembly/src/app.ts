import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  ActivitySqliteRepo,
  activitiesStore,
  createActivitiesModule,
} from '@polis/be-activities';
import {
  EventFile,
  type LanguageModel,
  OpenAiModel,
  SplitOutbox,
} from '@polis/be-app';
import { createAppsModule } from '@polis/be-apps';
import {
  createArtifactsModule,
  MemoryOpenTurns,
  SessionSqliteRepo,
  sessionReaders,
} from '@polis/be-artifacts';
import { createHistoryModule } from '@polis/be-history';
import { createLaborModule, WorkSqliteRepo } from '@polis/be-labor';
import { createPolisModule, PolisJsonRepo } from '@polis/be-polis';
import {
  createProjectsModule,
  ProjectJsonRepo,
  TaskJsonRepo,
} from '@polis/be-projects';
import {
  AnswerSqliteRepo,
  createQuestionnairesModule,
  questionnairesStore,
  RoundSqliteRepo,
} from '@polis/be-questionnaires';
import {
  CompanyDaySqliteRepo,
  CompanyWeekSqliteRepo,
  createReportsModule,
  DaySummarySqliteRepo,
  ReportingMarkSqliteRepo,
  ReportSqliteRepo,
  WeekReportSqliteRepo,
  WeekSummarySqliteRepo,
} from '@polis/be-reports';
import { createTrapsModule, TrapSqliteRepo } from '@polis/be-traps';
import { ActivitiesModuleDef } from '@polis/domain/activities/contract';
import { AppsModuleDef } from '@polis/domain/apps/contract';
import {
  ArtifactsModuleDef,
  ParseQuietSessionsJobDef,
} from '@polis/domain/artifacts/contract';
import { HistoryModuleDef } from '@polis/domain/history/contract';
import { LaborModuleDef, RecordWorkJobDef } from '@polis/domain/labor/contract';
import { PolisModuleDef } from '@polis/domain/polis/contract';
import {
  ExternalProjectsModuleDef,
  ProjectNoticeEvents,
  ProjectsModuleDef,
  TaskNoticeEvents,
} from '@polis/domain/projects/contract';
import {
  CloseDueRoundsJobDef,
  QuestionnairesModuleDef,
} from '@polis/domain/questionnaires/contract';
import {
  CollectDaySummariesJobDef,
  CompanyDayNoticeEvents,
  ExternalReportsModuleDef,
  ReportsModuleDef,
} from '@polis/domain/reports/contract';
import { TrapsModuleDef } from '@polis/domain/traps/contract';
import { type AppUser, POLIS_APP } from '@polis/kernel';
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
  type Clock,
  ConsoleLogger,
  type EventBus,
  FeedSender,
  HttpFeed,
  InProcEventBus,
  InProcInbox,
  InProcJobScheduler,
  InProcOutbox,
  InProcReplayStore,
  JsonlOperationLog,
  type Logger,
  type ModuleFactory,
  type Outbox,
  route,
  StoredOutbox,
  systemClock,
} from 'dmg-core/app';
import { SqliteStore } from 'dmg-core/app/sqlite';
import { users } from 'open-users/connect';
import type { AppEnv, AppPorts, CallerResolver } from './app.types';
import { AppCallerResolver } from './app-caller-resolver';
import { type DataBusy, DataErrors, DataLock } from './data-lock';

// gen:imports

/** Модели нет: заданий с ней тогда не запускают, поэтому её и не спросят. */
const NO_MODEL: LanguageModel = {
  name: '',
  askJson: async () => err('модель не названа'),
};

/**
 * Итог дня: модель думает, но недолго — с обычной глубиной итог компании не
 * уложился бы в срок.
 */
const SUMMARY_MODEL = { effort: 'low', timeoutMs: 120_000 } as const;

/**
 * Сколько задание не трогает каталог, отпустив его, мс. Очереди у замка нет:
 * ждущая команда пробует раз в 10 мс и без паузы не успела бы ни разу.
 */
const YIELD_MS = 30;

/** Все вести: каждая уходит приложению, которое в ней названо. */
const NOTICES = [
  ...Object.values(ProjectNoticeEvents),
  ...Object.values(TaskNoticeEvents),
  ...Object.values(CompanyDayNoticeEvents),
];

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
  /** Вести, что ждут шину; адреса нет — и файла нет. */
  private readonly outgoing: SqliteStore | undefined;
  /** База анкет: своя, и вести из неё ждут шину в ней же (D-PL-44). */
  private readonly questionnaires: SqliteStore;
  /** База мероприятий: своя, исходящих в ней нет. */
  private readonly activities: SqliteStore;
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
    const store = questionnairesStore({
      path: join(env.dataDir, 'questionnaires.db'),
      clock: ports.clock ?? systemClock,
    });
    this.questionnaires = store;
    const activities = activitiesStore({
      path: join(env.dataDir, 'activities.db'),
      clock: ports.clock ?? systemClock,
    });
    this.activities = activities;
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
            taskRepo: new TaskJsonRepo(join(env.dataDir, 'projects.task.json')),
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
      {
        def: ReportsModuleDef,
        create: (deps) =>
          createReportsModule({
            ...deps,
            reportRepo: new ReportSqliteRepo(join(env.dataDir, 'reports.db')),
            companyDayRepo: new CompanyDaySqliteRepo(
              join(env.dataDir, 'reports.db'),
            ),
            companyWeekRepo: new CompanyWeekSqliteRepo(
              join(env.dataDir, 'reports.db'),
            ),
            daySummaryRepo: new DaySummarySqliteRepo(
              join(env.dataDir, 'reports.db'),
            ),
            reportingMarkRepo: new ReportingMarkSqliteRepo(
              join(env.dataDir, 'reports.db'),
            ),
            weekReportRepo: new WeekReportSqliteRepo(
              join(env.dataDir, 'reports.db'),
            ),
            weekSummaryRepo: new WeekSummarySqliteRepo(
              join(env.dataDir, 'reports.db'),
            ),
            model: env.model
              ? new OpenAiModel(env.model, SUMMARY_MODEL)
              : NO_MODEL,
            // gen:repos:reports
          }),
      },
      {
        def: TrapsModuleDef,
        create: (deps) =>
          createTrapsModule({
            ...deps,
            trapRepo: new TrapSqliteRepo(join(env.dataDir, 'traps.db')),
            // gen:repos:traps
          }),
      },
      {
        def: QuestionnairesModuleDef,
        create: (deps) =>
          createQuestionnairesModule({
            ...deps,
            roundRepo: new RoundSqliteRepo(store),
            answerRepo: new AnswerSqliteRepo(store),
            exclusive: (work) => this.yielding(work),
            // gen:repos:questionnaires
          }),
      },
      {
        def: ActivitiesModuleDef,
        create: (deps) =>
          createActivitiesModule({
            ...deps,
            activityRepo: new ActivitySqliteRepo(activities),
            // gen:repos:activities
          }),
      },
      // gen:modules
    ];
    this.outgoing = App.outgoing(env, ports.clock ?? systemClock);
    const defs = modules.map(({ def }) => def);
    const context = App.context(env, ports, events, defs, this.outgoing);
    this.context = context;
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
   * ней.
   */
  dispatchByName<D extends AnyUseCaseDef = AnyUseCaseDef>(
    module: string,
    command: Command<D>,
    caller: Caller<AppUser>,
    trace: Trace,
  ): Promise<Result<OutputOf<D>, UseCaseErrorOf<D> | DataBusy>> {
    const def = this.operations.get(`${module}.${command.uc}`);
    const run = () => this.api.dispatchByName(module, command, caller, trace);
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

  /**
   * Создаёт базы анкет и мероприятий, если их нет. Зовёт сервис при запуске: с
   * первого же снимка обе в нём есть, и пропажу видно.
   */
  async openData(): Promise<void> {
    await this.questionnaires.commit([() => {}], []);
    await this.activities.commit([() => {}], []);
  }

  /** Подписывает реакции всех модулей; возвращает остановку. */
  start(): () => void {
    return this.api.subscribe();
  }

  /**
   * Относит вести шине; возвращает остановку. Зовёт только сервис: команда
   * свои лишь записывает, заберёт их он. Адреса нет — относить некуда.
   */
  startSending(): (() => Promise<void>) | undefined {
    const { feedUrl: url } = this.env;
    if (!url || !this.outgoing) return undefined;
    const { clock, logger } = this.context;
    const sender = new FeedSender({
      app: POLIS_APP,
      feed: new HttpFeed({ url }),
      stores: [this.outgoing, this.questionnaires],
      api: this.api,
      logger,
      clock,
    });
    sender.start();
    return () => sender.stop();
  }

  /** Пропадут ли вести операции: они у неё есть, а адреса шины нет. */
  losesNotices(module: string, uc: string): boolean {
    if (this.outgoing) return false;
    const def = this.operations.get(`${module}.${uc}`);
    if (def?.type !== 'command') return false;
    return def.emits.some(({ exposed }) => exposed);
  }

  /** Названа ли модель; нет — заданий, которым она нужна, не запускают. */
  get hasModel(): boolean {
    return this.env.model !== undefined;
  }

  /**
   * Запускает задания по расписанию; возвращает остановку. Каждое — в своём
   * планировщике: прогоны одного идут по очереди, и запись с концом кругов
   * ждали бы модель. Нет модели — идёт только конец кругов. Замок каталога
   * берёт он один (D-PL-30, D-PL-45). Остановка ждёт запись и круги: модель
   * отвечает до двух минут, а прерванный вызов повторит следующий запуск —
   * кусок и место итога так и ждут.
   */
  startJobs(): () => Promise<void> {
    const start = (module: AnyModuleDef) => {
      const scheduler = this.scheduler(module);
      scheduler.start();
      return scheduler;
    };
    const closing = start(QuestionnairesModuleDef);
    if (!this.hasModel) return () => closing.stop();
    const [parsing, recording, summing] = [
      start(ArtifactsModuleDef),
      start(LaborModuleDef),
      start(ReportsModuleDef),
    ];
    return async () => {
      void parsing.stop();
      void summing.stop();
      await Promise.all([recording.stop(), closing.stop()]);
    };
  }

  /**
   * Задания по одному разу, по порядку: разобрать, записать, подвести итог,
   * закончить круги.
   */
  async runJobs() {
    const parse = ParseQuietSessionsJobDef;
    const record = RecordWorkJobDef;
    const collect = CollectDaySummariesJobDef;
    const close = CloseDueRoundsJobDef;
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
      [collect.name]: await this.api.runJob(
        ReportsModuleDef,
        collect,
        Trace.forJob(collect),
      ),
      [close.name]: await this.api.runJob(
        QuestionnairesModuleDef,
        close,
        Trace.forJob(close),
      ),
    };
  }

  /** Дело задания под замком каталога, а за ним — время людям (D-PL-45). */
  private async yielding<T, E extends DomainError>(
    work: () => Promise<Result<T, E>>,
  ): Promise<Result<T, E | DataBusy>> {
    const { name } = CloseDueRoundsJobDef;
    const res = await this.locked(
      `${QuestionnairesModuleDef.name}.${name}`,
      work,
    );
    await Bun.sleep(YIELD_MS);
    return res;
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

  /** Файл вестей — отдельный: хранилища модулей остаются как были. */
  private static outgoing(env: AppEnv, clock: Clock): SqliteStore | undefined {
    if (!env.feedUrl) return undefined;
    return new SqliteStore({
      path: join(env.dataDir, 'outgoing.db'),
      modules: [ProjectsModuleDef, ReportsModuleDef],
      clock,
      outgoing: {
        modules: [ExternalProjectsModuleDef, ExternalReportsModuleDef],
        routes: NOTICES.map((event) =>
          route(event, ({ payload: { app } }) => ({ app })),
        ),
      },
    });
  }

  /**
   * Запись сначала в файл, затем реакциям: они найдут её записанной. Весть — в
   * свой файл; до реакций не доходит: о том же им сказала запись.
   */
  private static outbox(
    events: EventFile,
    bus: EventBus,
    modules: readonly AnyModuleDef[],
    logger: Logger,
    store: SqliteStore | undefined,
  ): Outbox {
    const reactions = new InProcOutbox(bus);
    const nobody: Outbox = { put: async () => {} };
    return new SplitOutbox({
      modules,
      records: {
        put: async (envelopes) => {
          await events.put(envelopes);
          await reactions.put(envelopes);
        },
      },
      notices: store && new StoredOutbox({ store, next: nobody, logger }),
    });
  }

  private static context(
    env: AppEnv,
    ports: AppPorts,
    events: EventFile,
    modules: readonly AnyModuleDef[],
    outgoing: SqliteStore | undefined,
  ): AppContext {
    const logger = ports.logger ?? new ConsoleLogger();
    const bus = ports.bus ?? new InProcEventBus(logger);
    const clock = ports.clock ?? systemClock;
    return {
      bus,
      outbox: App.outbox(events, bus, modules, logger, outgoing),
      inbox: new InProcInbox(),
      replay: new InProcReplayStore({ clock }),
      clock,
      logger,
      mode: env.mode,
      oplog: new JsonlOperationLog(join(env.dataDir, 'oplog')),
    };
  }
}
