import {
  ActivitySqliteRepo,
  activitiesStore,
  createActivitiesModule,
} from '@polis/be-activities';
import { EventMemory, type LanguageModel, SplitOutbox } from '@polis/be-app';
import { createAppsModule } from '@polis/be-apps';
import { createArtifactsModule, SessionSqliteRepo } from '@polis/be-artifacts';
import { createHistoryModule } from '@polis/be-history';
import { createLaborModule, WorkSqliteRepo } from '@polis/be-labor';
import { createPolisModule, PolisMemoryRepo } from '@polis/be-polis';
import {
  createProjectsModule,
  ProjectMemoryRepo,
  TaskMemoryRepo,
} from '@polis/be-projects';
import {
  AnswerSqliteRepo,
  createQuestionnairesModule,
  questionnairesStore,
  RoundSqliteRepo,
  unlocked,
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
import { ActivitiesModuleDef } from '@polis/domain/activities/contract';
import { AppsModuleDef } from '@polis/domain/apps/contract';
import { ArtifactsModuleDef } from '@polis/domain/artifacts/contract';
import { HistoryModuleDef } from '@polis/domain/history/contract';
import { LaborModuleDef } from '@polis/domain/labor/contract';
import { PolisModuleDef } from '@polis/domain/polis/contract';
import { ProjectsModuleDef } from '@polis/domain/projects/contract';
import {
  CloseDueRoundsJobDef,
  QuestionnairesModuleDef,
} from '@polis/domain/questionnaires/contract';
import { ReportsModuleDef } from '@polis/domain/reports/contract';
import {
  type Caller,
  type Command,
  CoreErrors,
  type DomainError,
  err,
  type Identified,
  type Result,
  type SerializedResult,
  Trace,
} from 'dmg-core';
import {
  ApiApp,
  type AppContext,
  type CommandTransport,
  InProcReplayStore,
} from 'dmg-core/app';
import { person, users } from 'open-users/connect';
import { examplesOf } from './examples';
import type { CompaniesSource } from './open-polis';

/** Журнал операций ведёт сервис; в журнале приложения им не место. */
const NO_LOG = { append: async () => {} };

/** Расписания в памяти нет: модель звать некому. */
const NO_MODEL: LanguageModel = {
  name: '',
  askJson: async () => err('модели нет'),
};

/**
 * «Труд» спрашивает «Артефакты», что ещё идёт. В памяти сессий нет и принять
 * их нечем: читать файлы и спрашивать модель некому.
 */
const NO_SESSIONS = {
  readers: {} as never,
  openTurns: {} as never,
  model: NO_MODEL,
};

/**
 * Сервис в памяти приложения вместо HTTP: те же модули и люди из примеров,
 * поэтому ответы те же, что у живого.
 */
export class CompaniesTransport implements CommandTransport<Identified> {
  private static readonly opened = new WeakMap<
    AppContext,
    Map<CompaniesSource, CompaniesTransport>
  >();

  /** Сервисы источника: он у теста в руках, а контекст приложения — не всегда. */
  private static readonly bySource = new WeakMap<
    CompaniesSource,
    CompaniesTransport[]
  >();

  private readonly service: ApiApp<Identified>;
  /** Записи кладутся в хранилище до первого ответа. */
  private readonly seeded: Promise<unknown>;

  /**
   * Один на приложение и источник: кого принял «Полис», того видят и
   * «Проекты». Production и негодный пример — исключение (ошибка сборки,
   * ERR-01).
   */
  static of(source: CompaniesSource, app: AppContext): CompaniesTransport {
    const mine = CompaniesTransport.opened.get(app) ?? new Map();
    CompaniesTransport.opened.set(app, mine);
    const known = mine.get(source);
    if (known) return known;
    const made = new CompaniesTransport(source, app);
    mine.set(source, made);
    const { bySource } = CompaniesTransport;
    bySource.set(source, [...(bySource.get(source) ?? []), made]);
    return made;
  }

  /** Один прогон задания у каждого приложения с этим источником. */
  static async closeDueRounds(source: CompaniesSource): Promise<void> {
    const known = CompaniesTransport.bySource.get(source);
    if (!known) {
      throw new Error('open-polis: с этим источником ничего не подключено');
    }
    const def = CloseDueRoundsJobDef;
    for (const { service, seeded } of known) {
      await seeded;
      const trace = Trace.forJob(def);
      const res = await service.runJob(QuestionnairesModuleDef, def, trace);
      if (!res.ok) throw new Error(`closeDueRounds: ${res.error.code}`);
    }
  }

  private constructor(
    private readonly source: CompaniesSource,
    app: AppContext,
  ) {
    if (app.mode === 'production') {
      throw new Error(
        'open-polis: компании в памяти — не для production, нужен адрес сервиса',
      );
    }
    const examples = examplesOf(source, app.clock());
    // Номера Telegram выдуманы: polis их не отдаёт, но у людей они обязательны.
    const people = examples.people.map((known, i) =>
      person({ ...known, telegramId: i + 1 }),
    );
    const polisRepo = new PolisMemoryRepo(examples.companies);
    const projectRepo = new ProjectMemoryRepo(examples.projects);
    const taskRepo = new TaskMemoryRepo();
    // Хранилища «Труда», «Артефактов», «Отчётности», «Анкет» и «Мероприятий» —
    // настоящие, база в памяти.
    const workRepo = new WorkSqliteRepo(':memory:');
    const sessionRepo = new SessionSqliteRepo(':memory:');
    const reportRepo = new ReportSqliteRepo(':memory:');
    const companyDayRepo = new CompanyDaySqliteRepo(':memory:');
    const companyWeekRepo = new CompanyWeekSqliteRepo(':memory:');
    const daySummaryRepo = new DaySummarySqliteRepo(':memory:');
    const reportingMarkRepo = new ReportingMarkSqliteRepo(':memory:');
    const weekReportRepo = new WeekReportSqliteRepo(':memory:');
    const weekSummaryRepo = new WeekSummarySqliteRepo(':memory:');
    const { clock } = app;
    const questionnaires = questionnairesStore({ path: ':memory:', clock });
    const activities = activitiesStore({ path: ':memory:', clock });
    // События сервиса остаются у него: между приложениями они не доставляются.
    // Дошли бы до шины приложения — его реакция срабатывала бы только в
    // разработке.
    const events = new EventMemory();
    this.seeded = Promise.all([
      events.put(examples.events),
      ...examples.works.map((work) => workRepo.save(work)),
    ]);
    // Номер запроса занят в хранилище приложения: общее отвергло бы действие.
    const replay = new InProcReplayStore({ clock: app.clock });
    // Вести в памяти никуда не уходят: тест приложения кладёт их в `MemoryFeed`.
    const outbox = new SplitOutbox({
      modules: [ProjectsModuleDef, QuestionnairesModuleDef],
      records: events,
    });
    const inner = { ...app, replay, outbox, oplog: NO_LOG };
    this.service = new ApiApp<Identified>(inner, [
      users({ people }),
      {
        def: PolisModuleDef,
        create: (deps) =>
          createPolisModule({ ...deps, polisRepo, records: events }),
      },
      {
        def: ProjectsModuleDef,
        create: (deps) =>
          createProjectsModule({
            ...deps,
            projectRepo,
            taskRepo,
            records: events,
          }),
      },
      {
        def: ArtifactsModuleDef,
        create: (deps) =>
          createArtifactsModule({ ...deps, ...NO_SESSIONS, sessionRepo }),
      },
      {
        def: LaborModuleDef,
        create: (deps) => createLaborModule({ ...deps, workRepo }),
      },
      {
        def: ReportsModuleDef,
        create: (deps) =>
          createReportsModule({
            ...deps,
            ...{ reportRepo, companyDayRepo, daySummaryRepo },
            ...{ companyWeekRepo, reportingMarkRepo, weekReportRepo },
            weekSummaryRepo,
            model: NO_MODEL,
          }),
      },
      {
        def: QuestionnairesModuleDef,
        create: (deps) =>
          createQuestionnairesModule({
            ...deps,
            roundRepo: new RoundSqliteRepo(questionnaires),
            answerRepo: new AnswerSqliteRepo(questionnaires),
            exclusive: unlocked,
          }),
      },
      {
        def: ActivitiesModuleDef,
        create: (deps) =>
          createActivitiesModule({
            ...deps,
            activityRepo: new ActivitySqliteRepo(activities),
          }),
      },
      {
        def: HistoryModuleDef,
        create: (deps) => createHistoryModule({ ...deps, records: events }),
      },
      { def: AppsModuleDef, create: createAppsModule },
    ]);
  }

  /** Как по сети: запрос подписан именем источника, а не каналом приложения. */
  private signed(trace: Trace): Trace {
    const { channel: _, ...rest } = trace.toJSON();
    const { app } = this.source;
    return Trace.fromJSON(app ? { ...rest, channel: { name: app } } : rest);
  }

  async send(
    module: string,
    command: Command,
    caller: Caller<Identified>,
    trace: Trace,
  ): Promise<SerializedResult> {
    await this.seeded;
    const res: Result<unknown, DomainError> = this.source.down
      ? CoreErrors.SERVICE_UNAVAILABLE.err({ service: module })
      : await this.service.dispatchByName(
          module,
          command,
          caller,
          this.signed(trace),
        );
    // Как по сети: полей со значением `undefined` в ответе живого сервиса нет.
    return JSON.parse(JSON.stringify(res));
  }
}
