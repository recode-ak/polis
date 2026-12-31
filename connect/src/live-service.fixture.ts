import {
  ActivitySqliteRepo,
  activitiesStore,
  createActivitiesModule,
} from '@polis/be-activities';
import { EventFile, SplitOutbox } from '@polis/be-app';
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
import {
  ActivitiesModuleDef,
  ExternalActivitiesModuleDef,
} from '@polis/domain/activities/contract';
import {
  AppsModuleDef,
  ExternalAppsModuleDef,
} from '@polis/domain/apps/contract';
import {
  ArtifactsModuleDef,
  ParseQuietSessionsJobDef,
} from '@polis/domain/artifacts/contract';
import {
  ExternalHistoryModuleDef,
  HistoryModuleDef,
} from '@polis/domain/history/contract';
import {
  ExternalLaborModuleDef,
  LaborModuleDef,
  RecordWorkJobDef,
} from '@polis/domain/labor/contract';
import {
  ExternalPolisModuleDef,
  PolisModuleDef,
} from '@polis/domain/polis/contract';
import {
  ExternalProjectsModuleDef,
  ProjectNoticeEvents,
  ProjectsModuleDef,
  TaskNoticeEvents,
} from '@polis/domain/projects/contract';
import {
  CloseDueRoundsJobDef,
  ExternalQuestionnairesModuleDef,
  QuestionnairesModuleDef,
} from '@polis/domain/questionnaires/contract';
import {
  CollectDaySummariesJobDef,
  CompanyDayNoticeEvents,
  ExternalReportsModuleDef,
  ReportsModuleDef,
} from '@polis/domain/reports/contract';
import { POLIS_APP } from '@polis/kernel';
import { type Identified, ok, Trace, UserCaller } from 'dmg-core';
import {
  ApiApp,
  CommandEndpoint,
  FeedSender,
  InProcReplayStore,
  type MemoryFeed,
  type OperationRecord,
  route,
  StoredOutbox,
} from 'dmg-core/app';
import { SqliteStore } from 'dmg-core/app/sqlite';
import { expectOk, testAppContext } from 'dmg-core/testing';
import { type UsersSource, users } from 'open-users/connect';

/** Что модель отвечает на любую сессию. */
export const TOLD = {
  topic: 'Форма заказа',
  phrase: 'Форма отправляет заказ',
  blocker: 'Нет ключа почты',
};

/** Отвечает одно и то же. */
const MODEL = { name: 'm-1', askJson: async () => ok(TOLD) };

/** Вести ждут шину в отдельном файле, как у сервиса. */
const noticeStore = (dir: string) =>
  new SqliteStore({
    path: `${dir}/outgoing.db`,
    modules: [ProjectsModuleDef, ReportsModuleDef],
    clock: Date.now,
    outgoing: {
      modules: [ExternalProjectsModuleDef, ExternalReportsModuleDef],
      routes: [TaskNoticeEvents, ProjectNoticeEvents, CompanyDayNoticeEvents]
        .flatMap((group) => Object.values(group))
        .map((event) => route(event, ({ payload: { app } }) => ({ app }))),
    },
  });

/**
 * Сервис polis за настоящим HTTP: компании и проекты заводят операциями, как
 * команда, записи работы — приёмом сессии и заданиями; модель — поддельная.
 */
export class LiveService {
  /** Журнал операций сервиса. */
  readonly operations: readonly OperationRecord[];
  readonly setNow: (at: number) => void;
  private readonly api: ApiApp<Identified>;
  private readonly server: ReturnType<typeof Bun.serve>;

  /** `dir` — каталог данных; `feed` — шина, куда он относит вести. */
  constructor(dir: string, people: UsersSource, feed?: MemoryFeed) {
    const { app, oplog, setNow } = testAppContext();
    this.operations = oplog.records;
    this.setNow = setNow;
    const events = new EventFile(`${dir}/events.json`);
    const outgoing = feed && noticeStore(dir);
    const { clock } = app;
    const path = `${dir}/questionnaires.db`;
    const questionnaires = questionnairesStore({ path, clock });
    const activities = activitiesStore({ path: `${dir}/activities.db`, clock });
    const outbox = new SplitOutbox({
      modules: [ProjectsModuleDef, ReportsModuleDef, QuestionnairesModuleDef],
      records: events,
      notices:
        outgoing &&
        new StoredOutbox({
          store: outgoing,
          next: { put: async () => {} },
          logger: app.logger,
        }),
    });
    // Как у настоящей сборки: повтор того же запроса узнаётся.
    const replay = new InProcReplayStore({ clock: app.clock });
    this.api = new ApiApp<Identified>({ ...app, outbox, replay }, [
      users(people),
      {
        def: PolisModuleDef,
        create: (deps) =>
          createPolisModule({
            ...deps,
            polisRepo: new PolisJsonRepo(`${dir}/polis.polis.json`),
            records: events,
          }),
      },
      {
        def: ProjectsModuleDef,
        create: (deps) =>
          createProjectsModule({
            ...deps,
            projectRepo: new ProjectJsonRepo(`${dir}/projects.project.json`),
            taskRepo: new TaskJsonRepo(`${dir}/projects.task.json`),
            records: events,
          }),
      },
      {
        def: ArtifactsModuleDef,
        create: (deps) =>
          createArtifactsModule({
            ...deps,
            sessionRepo: new SessionSqliteRepo(`${dir}/artifacts.db`),
            readers: sessionReaders,
            openTurns: new MemoryOpenTurns(),
            model: MODEL,
          }),
      },
      {
        def: LaborModuleDef,
        create: (deps) =>
          createLaborModule({
            ...deps,
            workRepo: new WorkSqliteRepo(`${dir}/labor.db`),
          }),
      },
      {
        def: ReportsModuleDef,
        create: (deps) =>
          createReportsModule({
            ...deps,
            reportRepo: new ReportSqliteRepo(`${dir}/reports.db`),
            companyDayRepo: new CompanyDaySqliteRepo(`${dir}/reports.db`),
            companyWeekRepo: new CompanyWeekSqliteRepo(`${dir}/reports.db`),
            daySummaryRepo: new DaySummarySqliteRepo(`${dir}/reports.db`),
            weekReportRepo: new WeekReportSqliteRepo(`${dir}/reports.db`),
            weekSummaryRepo: new WeekSummarySqliteRepo(`${dir}/reports.db`),
            reportingMarkRepo: new ReportingMarkSqliteRepo(`${dir}/reports.db`),
            model: MODEL,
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
    if (feed && outgoing) {
      const { logger } = app;
      const stores = [outgoing, questionnaires];
      const about = { app: POLIS_APP, api: this.api, clock, logger };
      feed.attach(POLIS_APP, new FeedSender({ ...about, feed, stores }));
    }
    const endpoint = new CommandEndpoint(
      this.api,
      [
        ExternalPolisModuleDef,
        ExternalProjectsModuleDef,
        ExternalLaborModuleDef,
        ExternalReportsModuleDef,
        ExternalQuestionnairesModuleDef,
        ExternalActivitiesModuleDef,
        ExternalHistoryModuleDef,
        ExternalAppsModuleDef,
      ],
      app.logger,
    );
    this.server = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: endpoint.handle,
    });
  }

  get url(): string {
    return `http://127.0.0.1:${this.server.port}`;
  }

  /** Действие человека — внутри сервиса, как командой. */
  async act(
    uuid: string,
    uc: string,
    input: object,
    module: string = PolisModuleDef.name,
  ): Promise<unknown> {
    const caller = new UserCaller<Identified>({ uuid });
    const res = await this.api.dispatchByName(
      module,
      { uc, input },
      caller,
      Trace.fromRequest({
        requestId: crypto.randomUUID(),
        channel: { name: 'cli' },
      }),
    );
    return expectOk(res);
  }

  /** Разобрать затихшее и записать — то, что сервис делает по расписанию. */
  async recordWork(): Promise<void> {
    const parse = ParseQuietSessionsJobDef;
    const record = RecordWorkJobDef;
    await this.api.runJob(ArtifactsModuleDef, parse, Trace.forJob(parse));
    await this.api.runJob(LaborModuleDef, record, Trace.forJob(record));
  }

  /** Собрать итоги дня, что уже пора: сервис делает это раз в час. */
  async collectDays(): Promise<void> {
    const def = CollectDaySummariesJobDef;
    expectOk(await this.api.runJob(ReportsModuleDef, def, Trace.forJob(def)));
  }

  /** Закончить круги, которым пора: сервис делает это раз в минуту. */
  async closeDueRounds(): Promise<void> {
    const def = CloseDueRoundsJobDef;
    const trace = Trace.forJob(def);
    expectOk(await this.api.runJob(QuestionnairesModuleDef, def, trace));
  }

  async down(): Promise<void> {
    await this.server.stop(true);
  }
}
