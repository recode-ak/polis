import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import type { App } from '@polis/assembly';
import {
  AcceptSessionPartUcDef,
  ArtifactsModuleDef,
} from '@polis/domain/artifacts/contract';
import {
  AcceptGoalUcDef,
  AddGoalUcDef,
  CancelProjectUcDef,
  CancelTaskUcDef,
  ChangeProjectUcDef,
  ChangeTaskUcDef,
  CompleteTaskUcDef,
  CreateTaskUcDef,
  GetProjectUcDef,
  ListNestedGoalsUcDef,
  ListOpenProjectsUcDef,
  ListProjectsUcDef,
  ListTasksUcDef,
  ProjectsModuleDef,
  ReturnGoalUcDef,
  StartGoalUcDef,
  SubmitGoalUcDef,
} from '@polis/domain/projects/contract';
import {
  EditTrapUcDef,
  FindTrapsUcDef,
  OpenTrapUcDef,
  OutdateTrapUcDef,
  RecordTrapUcDef,
  TrapsModuleDef,
} from '@polis/domain/traps/contract';
import { AGENT } from '@polis/kernel';
import {
  CoreErrors,
  type DomainError,
  ErrorDef,
  type ErrorKind,
  err,
  type Result,
  serializeError,
} from 'dmg-core';
import { type Logger, Trace } from 'dmg-core/app';
import type { IntakeKeys } from './intake-keys';

/** Наружу приём выводит nginx той же машины. */
const HOSTNAME = '127.0.0.1';

/**
 * Предел тела, и сжатого, и распакованного: 8 МБ строк в JSON занимают до 16,
 * остальное — каталоги проектов и первая строка файла.
 */
const MAX_BODY_BYTES = 20 * 1024 * 1024;

/** Как у входа платформы (`transport.md` § 2): свою таблицу он не отдаёт. */
const STATUS: Record<ErrorKind, number> = {
  validation: 422,
  unauthorized: 401,
  access: 403,
  not_found: 404,
  conflict: 409,
  internal: 500,
};

/** Что приёму нужно от приложения. */
export type IntakeApp = Pick<App, 'callers' | 'dispatchByName'>;

export type IntakeSpec = {
  /** 0 — любой свободный. */
  readonly port: number;
  readonly keys: IntakeKeys;
};

type Named = { readonly name: string };
/** Дела: `look` — любому ключу, `lead` — кому дали их вести. */
type Deeds = 'look' | 'lead';
type Route = readonly [module: Named, uc: Named, deeds?: Deeds];

const deed = (address: string, uc: Named, deeds: Deeds) =>
  [`POST /deeds/${address}`, [ProjectsModuleDef, uc, deeds]] as const;

/** Всё, что можно по ключу: адрес → операция. */
const ROUTES = new Map<string, Route>([
  ['POST /session-parts', [ArtifactsModuleDef, AcceptSessionPartUcDef]],
  ['GET /projects', [ProjectsModuleDef, ListOpenProjectsUcDef]],
  ['POST /traps/find', [TrapsModuleDef, FindTrapsUcDef]],
  ['POST /traps/open', [TrapsModuleDef, OpenTrapUcDef]],
  ['POST /traps/record', [TrapsModuleDef, RecordTrapUcDef]],
  ['POST /traps/edit', [TrapsModuleDef, EditTrapUcDef]],
  ['POST /traps/outdate', [TrapsModuleDef, OutdateTrapUcDef]],
  deed('project', GetProjectUcDef, 'look'),
  deed('projects', ListProjectsUcDef, 'look'),
  deed('goals', ListNestedGoalsUcDef, 'look'),
  deed('tasks', ListTasksUcDef, 'look'),
  deed('goal/add', AddGoalUcDef, 'lead'),
  deed('goal/start', StartGoalUcDef, 'lead'),
  deed('goal/change', ChangeProjectUcDef, 'lead'),
  deed('goal/submit', SubmitGoalUcDef, 'lead'),
  deed('goal/cancel', CancelProjectUcDef, 'lead'),
  deed('goal/accept', AcceptGoalUcDef, 'lead'),
  deed('goal/return', ReturnGoalUcDef, 'lead'),
  deed('task/add', CreateTaskUcDef, 'lead'),
  deed('task/change', ChangeTaskUcDef, 'lead'),
  deed('task/done', CompleteTaskUcDef, 'lead'),
  deed('task/cancel', CancelTaskUcDef, 'lead'),
]);

/**
 * Приём сессий из сети (D-PL-31), список открытых проектов — агент на машине
 * называет их словами, — общие ловушки и дела проекта (D-PL-40). Кто спрашивает,
 * говорит ключ, а что это агент — адрес, а не тело или заголовок; без ключа
 * тело не читается. Причина отказа — без ключа и без слов части: они
 * осели бы в логе.
 * @see docs/guides/sessions.md
 */
export class IntakeServer {
  private readonly server: Bun.Server<undefined>;

  private constructor(
    private readonly app: IntakeApp,
    private readonly spec: IntakeSpec,
    private readonly logger: Logger,
  ) {
    this.server = Bun.serve({
      hostname: HOSTNAME,
      port: spec.port,
      maxRequestBodySize: MAX_BODY_BYTES,
      fetch: (request) => this.handle(request),
    });
  }

  /** Порт занят — исключение. */
  static start(app: IntakeApp, spec: IntakeSpec, logger: Logger): IntakeServer {
    return new IntakeServer(app, spec, logger);
  }

  get url(): string {
    return `http://${HOSTNAME}:${this.server.port}`;
  }

  /** Новых подач не берёт, начатые дорабатывает. */
  async stop(): Promise<void> {
    await this.server.stop();
  }

  private async handle(request: Request): Promise<Response> {
    // Негодный `Host` — не адрес: исключение ушло бы страницей с кодом.
    const address = `${request.method} ${URL.parse(request.url)?.pathname}`;
    const route = ROUTES.get(address);
    if (!route) return new Response('нет такого адреса', { status: 404 });
    const { keys } = this.spec;
    const authorization = request.headers.get('authorization');
    const personId = keys.personOf(authorization);
    if (!personId) return this.refuse(401, 'ключ неизвестен');
    const [module, uc, deeds] = route;
    if (deeds === 'lead' && !keys.leadsDeeds(authorization)) {
      return this.refuse(403, 'этому ключу дела вести не дали');
    }
    const body =
      request.method === 'GET' ? { input: {} } : await unpacked(request);
    if ('status' in body) return this.refuse(body.status, body.reason);
    try {
      const command = { uc: uc.name, input: body.input };
      const channel = deeds ? AGENT : 'intake';
      return respond(
        await this.dispatch(personId, channel, module.name, command),
      );
    } catch (error) {
      this.logger.error('intake', 'Непредвиденный сбой', serializeError(error));
      return respond(CoreErrors.SERVER_INTERNAL.err());
    }
  }

  private async dispatch(
    personId: string,
    channel: string,
    module: string,
    command: { uc: string; input: unknown },
  ): Promise<Result<unknown, DomainError>> {
    // Без id клиента: команду с ним отсев повторов держал бы в памяти сутки.
    const trace = Trace.fromRequest({ channel: { name: channel } }, () => {});
    const who = await this.app.callers.resolve(personId, trace);
    if (!who.ok) return who;
    return this.app.dispatchByName(module, command, who.value, trace);
  }

  private refuse(status: number, reason: string): Response {
    this.logger.warn('intake', `Отказ ${status}: ${reason}`);
    return new Response(reason, { status });
  }
}

type Refusal = { readonly status: number; readonly reason: string };

/** Тело: gzip, в нём JSON. Распаковка обрывается на пределе. */
async function unpacked(
  request: Request,
): Promise<{ readonly input: unknown } | Refusal> {
  try {
    const packed = await request.bytes();
    const body = await promisify(gunzip)(packed, {
      maxOutputLength: MAX_BODY_BYTES,
    });
    return { input: JSON.parse(body.toString()) };
  } catch (error) {
    // Сам текст исключения не берём: у JSON.parse в нём кусок тела.
    const isLarge =
      error instanceof Error &&
      'code' in error &&
      error.code === 'ERR_BUFFER_TOO_LARGE';
    return isLarge
      ? { status: 413, reason: 'больше предела' }
      : { status: 400, reason: 'не gzip или не JSON' };
  }
}

function respond(res: Result<unknown, DomainError>): Response {
  if (res.ok) return Response.json(res);
  return Response.json(err(ErrorDef.serialize(res.error)), {
    status: STATUS[res.error.kind],
  });
}
