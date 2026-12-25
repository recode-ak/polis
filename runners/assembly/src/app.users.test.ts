import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  GetHistoryUcDef,
  HistoryModuleDef,
} from '@polis/domain/history/contract';
import {
  AcceptMemberUcDef,
  GetPolisUcDef,
  ListPolisesUcDef,
  PolisModuleDef,
  RegisterPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  AddStageUcDef,
  CreateProjectUcDef,
  GetProjectUcDef,
  ListProjectsUcDef,
  ProjectsModuleDef,
} from '@polis/domain/projects/contract';
import { UserModuleDef } from '@polis/domain/user/contract';
import { GuestCaller, type Identified } from 'dmg-core';
import { ApiApp, CommandEndpoint, Trace } from 'dmg-core/app';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  testAppContext,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person, users } from 'open-users/connect';
import { App } from './app';

// Приложение и сервис людей за настоящим HTTP: сервис выключают посреди
// теста. Каждый шаг — новое приложение, как новый процесс: люди — из файла
// копии. Свежая копия отвечает без запроса, поэтому после выключения часы
// ушли на два часа: проверяется сбой, а не возраст копии.

const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
const OLEG = testUuid('oleg');
const STRANGER = testUuid('stranger');
const T0 = Date.UTC(2026, 11, 23);
const LATER = T0 + 2 * 3_600_000;

const PEOPLE = [
  person({ uuid: LEADER, name: 'Нурболат', telegramId: 1001, nick: 'nur' }),
  person({ uuid: VERA, name: 'Вера', telegramId: 1002 }),
  person({ uuid: OLEG, name: 'Олег', telegramId: 1003 }),
];

const dir = useTempDir('app-users-');
const trace = () =>
  Trace.fromRequest({
    requestId: crypto.randomUUID(),
    channel: { name: 'cli' },
  });

let service: ReturnType<typeof Bun.serve>;
let logger: MemoryLogger;
beforeEach(() => {
  logger = new MemoryLogger();
  const { app } = testAppContext();
  const api = new ApiApp<Identified>(app, [users({ people: PEOPLE })]);
  const entry = new CommandEndpoint(api, [UserModuleDef], app.logger);
  service = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: entry.handle,
  });
});
const switchOff = () => service.stop(true);
afterEach(switchOff);

/** `copy` — имя файла копии: другой файл — polis этих людей не видел. */
const appAt = (at: number, copy = 'users-copy.json') =>
  new App(
    {
      mode: 'test',
      dataDir: dir().path,
      users: {
        url: `http://127.0.0.1:${service.port}`,
        app: 'polis',
        copy: dir().file(copy),
      },
    },
    { bus: new AwaitingBus(), logger, clock: () => at },
  );

/** Запрос к сервису ушёл и не дошёл — ответила не свежая копия. */
const expectServiceMissed = () =>
  expect(logger.records.map(({ message }) => message)).toContain(
    'Сервис недоступен: нет ответа',
  );

type Module = { readonly name: string };
type Command = { readonly uc: string; readonly input: unknown };

/** Команда, как её ведёт раннер: сначала вход узнаёт человека. */
async function act(app: App, module: Module, command: Command, by = LEADER) {
  const at = trace();
  const caller = expectOk(await app.callers.resolve(by, at));
  return app.dispatchByName(module.name, command, caller, at);
}

const accept = (polisId: string, personId: string) =>
  AcceptMemberUcDef.command({ polisId, personId, voice: false, basis: 'код' });

/** Компания Нурболата с Верой и её проект; всех спросили у сервиса. */
async function live() {
  const app = appAt(T0);
  const register = RegisterPolisUcDef.command({
    name: 'u7-dev',
    leaderId: LEADER,
    basis: 'так решили',
  });
  const made = expectOk(await act(app, PolisModuleDef, register));
  const { polisId } = made as { polisId: string };
  expectOk(await act(app, PolisModuleDef, accept(polisId, VERA)));
  const create = CreateProjectUcDef.command({
    polisId,
    name: 'open-polis',
    result: 'Работает',
    managerId: VERA,
  });
  const started = expectOk(await act(app, ProjectsModuleDef, create));
  const { projectId } = started as { projectId: string };
  const stage = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
  const add = AddStageUcDef.command({ projectId, ...stage });
  expectOk(await act(app, ProjectsModuleDef, add, VERA));
  return { polisId, projectId };
}

/** Все чтения, где называют людей, — от гостя. */
async function readAll(
  app: App,
  { polisId, projectId }: Awaited<ReturnType<typeof live>>,
) {
  const reads: readonly (readonly [Module, Command])[] = [
    [PolisModuleDef, ListPolisesUcDef.command({})],
    [PolisModuleDef, GetPolisUcDef.command({ polisId })],
    [HistoryModuleDef, GetHistoryUcDef.command({ objectId: polisId })],
    [ProjectsModuleDef, ListProjectsUcDef.command({ polisId })],
    [ProjectsModuleDef, GetProjectUcDef.command({ projectId })],
    [HistoryModuleDef, GetHistoryUcDef.command({ objectId: projectId })],
  ];
  const answers: unknown[] = [];
  for (const [module, command] of reads) {
    const guest = new GuestCaller();
    answers.push(
      expectOk(await app.dispatchByName(module.name, command, guest, trace())),
    );
  }
  return answers;
}

/** Тот же ответ, но люди названы только идентификатором. */
const unsigned = (answers: unknown[]) =>
  JSON.parse(JSON.stringify(answers), (_, value) =>
    typeof value?.personId === 'string' ? { personId: value.personId } : value,
  );

describe('App и сервис людей по HTTP', () => {
  it('сервис отвечает: имена его; незнакомого не принять — POLIS_PERSON_UNKNOWN', async () => {
    const ids = await live();
    const app = appAt(LATER);

    const [, polis] = await readAll(app, ids);
    expect(polis).toMatchObject({
      leader: { personId: LEADER, name: 'Нурболат' },
      members: [
        { person: { personId: LEADER, name: 'Нурболат' } },
        { person: { personId: VERA, name: 'Вера' } },
      ],
    });
    const res = await act(app, PolisModuleDef, accept(ids.polisId, STRANGER));
    expect(expectErr(res, 'POLIS_PERSON_UNKNOWN').payload).toEqual({
      personIds: [STRANGER],
    });
  });

  it('сервис выключен, люди в копии — все чтения слово в слово прежние', async () => {
    const ids = await live();
    const before = await readAll(appAt(T0), ids);
    expect(before).not.toEqual(unsigned(before));
    await switchOff();

    expect(await readAll(appAt(LATER), ids)).toEqual(before);
    expectServiceMissed();
  });

  it('сервис выключен, в копии один из двоих — без имени только второй', async () => {
    const ids = await live();
    // Вторая копия видела только руководителя.
    expectOk(await appAt(T0, 'part.json').callers.resolve(LEADER, trace()));
    await switchOff();

    const [, polis] = await readAll(appAt(LATER, 'part.json'), ids);

    const { members } = polis as { members: { person: unknown }[] };
    expect(members.map((member) => member.person)).toEqual([
      { personId: LEADER, name: 'Нурболат' },
      { personId: VERA },
    ]);
    expectServiceMissed();
  });

  it('сервис выключен, копии нет — гостю всё без имён, а названному отказ, не гость', async () => {
    const ids = await live();
    const before = await readAll(appAt(T0), ids);
    await switchOff();
    const app = appAt(LATER, 'empty.json');

    expect(await readAll(app, ids)).toEqual(unsigned(before));
    const res = await app.callers.resolve(LEADER, trace());
    expect(expectErr(res, 'SERVICE_UNAVAILABLE').payload).toEqual({
      service: 'user',
    });
    expectServiceMissed();
  });

  it('сервис выключен: незнакомого копии не принять, компания прежняя', async () => {
    const ids = await live();
    const before = await readAll(appAt(T0), ids);
    await switchOff();

    const res = await act(
      appAt(LATER),
      PolisModuleDef,
      accept(ids.polisId, OLEG),
    );

    expectErr(res, 'SERVICE_UNAVAILABLE');
    expect(await readAll(appAt(LATER), ids)).toEqual(before);
    expectServiceMissed();
  });

  it('сервис выключен, люди в копии — и компания заводится, и человека в неё принимают', async () => {
    await live();
    await switchOff();
    const app = appAt(LATER);

    const register = RegisterPolisUcDef.command({
      name: 'open-school',
      leaderId: VERA,
      basis: 'так решили',
    });
    const made = expectOk(await act(app, PolisModuleDef, register, VERA));
    const { polisId } = made as { polisId: string };
    expectOk(await act(app, PolisModuleDef, accept(polisId, LEADER), VERA));
    expectServiceMissed();
  });
});
