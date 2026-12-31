import { ExternalActivitiesModuleDef } from '@polis/domain/activities/contract';
import { ExternalAppsModuleDef } from '@polis/domain/apps/contract';
import { ExternalHistoryModuleDef } from '@polis/domain/history/contract';
import { ExternalLaborModuleDef } from '@polis/domain/labor/contract';
import { ExternalPolisModuleDef } from '@polis/domain/polis/contract';
import { ExternalProjectsModuleDef } from '@polis/domain/projects/contract';
import { ExternalQuestionnairesModuleDef } from '@polis/domain/questionnaires/contract';
import { ExternalReportsModuleDef } from '@polis/domain/reports/contract';
import { serializeError } from 'dmg-core';
import { CommandEndpoint, type EndpointApi, type Logger } from 'dmg-core/app';

/** Только своя машина: вход верит вызывающему, поэтому адрес не настраивается. */
const HOSTNAME = '127.0.0.1';

/** Что открыто другим приложениям; внутренний модуль вход не примет. */
const OPEN = [
  ExternalPolisModuleDef,
  ExternalProjectsModuleDef,
  ExternalLaborModuleDef,
  ExternalReportsModuleDef,
  ExternalQuestionnairesModuleDef,
  ExternalActivitiesModuleDef,
  ExternalHistoryModuleDef,
  ExternalAppsModuleDef,
];

/** Что серверу нужно от приложения. */
export type ServedApp = EndpointApi & {
  /** Сколько компаний; данные не читаются — исключение. */
  checkData(): Promise<number>;
};

/** Вход сервиса по HTTP: операции договоров и `/health`. */
export class PolisServer {
  private constructor(private readonly server: Bun.Server<undefined>) {}

  /** Порт 0 — любой свободный; занят — исключение. */
  static start(app: ServedApp, port: number, logger: Logger): PolisServer {
    const { handle } = new CommandEndpoint(app, OPEN, logger);
    const server = Bun.serve({
      hostname: HOSTNAME,
      port,
      fetch: (request) =>
        new URL(request.url).pathname === '/health'
          ? PolisServer.health(app, logger)
          : handle(request),
    });
    return new PolisServer(server);
  }

  get url(): string {
    return `http://${HOSTNAME}:${this.server.port}`;
  }

  /** Новых запросов не берёт, начатые дорабатывает. */
  async stop(): Promise<void> {
    await this.server.stop();
  }

  private static async health(
    app: ServedApp,
    logger: Logger,
  ): Promise<Response> {
    try {
      return new Response(`компаний — ${await app.checkData()}`);
    } catch (error) {
      logger.error('health', 'Данные не читаются', serializeError(error));
      return new Response('данные не читаются', { status: 503 });
    }
  }
}
