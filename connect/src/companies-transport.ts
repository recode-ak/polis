import {
  CompanyExamples,
  createPolisModule,
  PolisMemoryRepo,
} from '@polis/be-polis';
import { PolisModuleDef } from '@polis/domain/polis/contract';
import {
  type Caller,
  type Command,
  CoreErrors,
  type DomainError,
  ErrorDef,
  err,
  type Identified,
  type Result,
  type SerializedResult,
  type Trace,
} from 'dmg-core';
import { ApiApp, type AppContext, type CommandTransport } from 'dmg-core/app';
import { person, users } from 'open-users/connect';
import type { CompaniesSource } from './open-polis';

/** Журнал операций ведёт сервис; в журнале приложения им не место. */
const NO_LOG = { append: async () => {} };

/**
 * Сервис в памяти приложения вместо HTTP: тот же модуль «Полис» и люди из
 * примеров, поэтому ответы те же, что у живого.
 */
export class CompaniesTransport<U extends Identified>
  implements CommandTransport<U>
{
  private readonly service: ApiApp<U>;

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
    const examples = new CompanyExamples(source.companies, app.clock());
    // Номера Telegram выдуманы: polis их не отдаёт, но у людей они обязательны.
    const people = examples.people.map((known, i) =>
      person({ ...known, telegramId: i + 1 }),
    );
    const polisRepo = new PolisMemoryRepo(examples.companies);
    this.service = new ApiApp<U>({ ...app, oplog: NO_LOG }, [
      users({ people }),
      {
        def: PolisModuleDef,
        create: (deps) => createPolisModule({ ...deps, polisRepo }),
      },
    ]);
  }

  async send(
    module: string,
    command: Command,
    caller: Caller<U>,
    trace: Trace,
  ): Promise<SerializedResult> {
    const res: Result<unknown, DomainError> = this.source.down
      ? CoreErrors.SERVICE_UNAVAILABLE.err({ service: module })
      : await this.service.dispatchByName(module, command, caller, trace);
    const wire = res.ok ? res : err(ErrorDef.serialize(res.error));
    // Как по сети: полей со значением `undefined` в ответе живого сервиса нет.
    return JSON.parse(JSON.stringify(wire));
  }
}
