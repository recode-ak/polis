import { createArtifactsModule, SessionSqliteRepo } from '@polis/be-artifacts';
import { createLaborModule, WorkSqliteRepo } from '@polis/be-labor';
import { createPolisModule, PolisMemoryRepo } from '@polis/be-polis';
import { createProjectsModule, ProjectMemoryRepo } from '@polis/be-projects';
import { ArtifactsModuleDef } from '@polis/domain/artifacts/contract';
import { LaborModuleDef } from '@polis/domain/labor/contract';
import { PolisModuleDef } from '@polis/domain/polis/contract';
import { ProjectsModuleDef } from '@polis/domain/projects/contract';
import {
  type Caller,
  type Command,
  CoreErrors,
  type DomainError,
  err,
  type Identified,
  type Result,
  type SerializedResult,
  type Trace,
} from 'dmg-core';
import { ApiApp, type AppContext, type CommandTransport } from 'dmg-core/app';
import { person, users } from 'open-users/connect';
import { examplesOf } from './examples';
import type { CompaniesSource } from './open-polis';

/** Журнал операций ведёт сервис; в журнале приложения им не место. */
const NO_LOG = { append: async () => {} };

/**
 * «Труд» спрашивает «Артефакты», что ещё идёт. В памяти сессий нет и принять
 * их нечем: читать файлы и спрашивать модель некому.
 */
const NO_SESSIONS = {
  readers: {} as never,
  openTurns: {} as never,
  model: { name: '', askJson: async () => err('модели нет') },
};

/**
 * Сервис в памяти приложения вместо HTTP: те же модули и люди из примеров,
 * поэтому ответы те же, что у живого.
 */
export class CompaniesTransport<U extends Identified>
  implements CommandTransport<U>
{
  private readonly service: ApiApp<U>;
  /** Записи кладутся в хранилище до первого ответа. */
  private readonly seeded: Promise<unknown>;

  /** Production и негодный пример — исключение (ошибка сборки, ERR-01). */
  constructor(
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
    // Хранилища «Труда» и «Артефактов» — настоящие, база в памяти.
    const workRepo = new WorkSqliteRepo(':memory:');
    const sessionRepo = new SessionSqliteRepo(':memory:');
    this.seeded = Promise.all(
      examples.works.map((work) => workRepo.save(work)),
    );
    this.service = new ApiApp<U>({ ...app, oplog: NO_LOG }, [
      users({ people }),
      {
        def: PolisModuleDef,
        create: (deps) => createPolisModule({ ...deps, polisRepo }),
      },
      {
        def: ProjectsModuleDef,
        create: (deps) => createProjectsModule({ ...deps, projectRepo }),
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
    ]);
  }

  async send(
    module: string,
    command: Command,
    caller: Caller<U>,
    trace: Trace,
  ): Promise<SerializedResult> {
    await this.seeded;
    const res: Result<unknown, DomainError> = this.source.down
      ? CoreErrors.SERVICE_UNAVAILABLE.err({ service: module })
      : await this.service.dispatchByName(module, command, caller, trace);
    // Как по сети: полей со значением `undefined` в ответе живого сервиса нет.
    return JSON.parse(JSON.stringify(res));
  }
}
