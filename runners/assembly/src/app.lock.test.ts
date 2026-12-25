import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
  spyOn,
} from 'bun:test';
import { PolisModuleDef } from '@polis/domain/polis/contract';
import { ProjectsModuleDef } from '@polis/domain/projects/contract';
import { GuestCaller, UserCaller } from 'dmg-core';
import { Trace } from 'dmg-core/app';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';
import { DataLock } from './data-lock';

// Действия разом: каждое целиком видит запись предыдущего. Настоящими
// процессами то же проверяет тест сервиса.

const LEADER = testUuid('nurbolat');
const people = [person({ uuid: LEADER, name: 'Нурболат', telegramId: 1001 })];

const dir = useTempDir('app-lock-');
const newApp = (logger = new MemoryLogger()) =>
  new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger },
  );
afterEach(() => jest.restoreAllMocks());

type Module = typeof PolisModuleDef | typeof ProjectsModuleDef;

const act = (app: App, module: Module, uc: string, input: object) =>
  app.dispatchByName(
    module.name,
    { uc, input },
    new UserCaller({ uuid: LEADER }),
    Trace.fromRequest({ requestId: crypto.randomUUID() }),
  );

const list = async (app: App) => {
  const res = await app.dispatchByName(
    PolisModuleDef.name,
    { uc: 'listPolises', input: {} },
    new GuestCaller(),
    Trace.fromRequest({ requestId: crypto.randomUUID() }),
  );
  return (expectOk(res) as { name: string }[]).map(({ name }) => name).sort();
};

describe('каталог занят другим', () => {
  it('чтение отвечает сразу, действие ждёт и исполняется, когда отпустили', async () => {
    const app = newApp();
    expectOk(
      await act(app, PolisModuleDef, 'registerPolis', {
        name: 'u7',
        leaderId: LEADER,
        basis: 'так решили',
      }),
    );
    const entered = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const other = new DataLock(dir().path).run(async () => {
      entered.resolve();
      await finish.promise;
      return { ok: true, value: undefined };
    });
    await entered.promise;

    const second = act(app, PolisModuleDef, 'registerPolis', {
      name: 'dev',
      leaderId: LEADER,
      basis: 'так решили',
    });
    // Незнакомая операция данных не трогает — ждать ей нечего.
    expectErr(
      await act(app, PolisModuleDef, 'dropPolis', {}),
      'OPERATION_NOT_FOUND',
    );
    await Bun.sleep(50);
    expect(await list(app)).toEqual(['u7']);

    finish.resolve();
    await other;
    expectOk(await second);
    expect(await list(app)).toEqual(['dev', 'u7']);
  });
});

it('не дождалось — DATA_BUSY, в логе какое действие и сколько ждало; прошло — строки нет', async () => {
  const logger = new MemoryLogger();
  const app = newApp(logger);
  const register = (name: string) =>
    act(app, PolisModuleDef, 'registerPolis', {
      name,
      leaderId: LEADER,
      basis: 'так решили',
    });
  expectOk(await register('u7'));
  expectErr(await register('u7'), 'POLIS_NAME_TAKEN');
  expect(logger.records).toEqual([]);

  const finish = Promise.withResolvers<void>();
  const other = new DataLock(dir().path).run(async () => {
    await finish.promise;
    return { ok: true, value: undefined };
  });
  // Срок замка — 10 с: часы идут по 6 с за взгляд.
  let now = 0;
  spyOn(performance, 'now').mockImplementation(() => {
    now += 6000;
    return now;
  });
  expectErr(await register('dev'), 'DATA_BUSY');
  finish.resolve();
  await other;

  const [said, ...others] = logger.records;
  expect(others).toEqual([]);
  expect(said).toMatchObject({
    level: 'warn',
    source: 'polis.registerPolis',
    message: 'Данные заняты: действие не исполнялось',
  });
  expect(said?.meta?.waitedMs).toBeGreaterThanOrEqual(10_000);
});

describe('два действия разом', () => {
  let app: App;
  let polisId: string;
  let projects: string[];
  const register = (name: string) =>
    act(app, PolisModuleDef, 'registerPolis', {
      name,
      leaderId: LEADER,
      basis: 'так решили',
    });
  const create = (name: string) =>
    act(app, ProjectsModuleDef, 'createProject', {
      polisId,
      name,
      result: 'Работает',
      managerId: LEADER,
    });
  beforeEach(async () => {
    app = newApp();
    ({ polisId } = expectOk(await register('u7-dev')) as { polisId: string });
    projects = [];
    for (const name of ['Портал', 'Сайт']) {
      const made = expectOk(await create(name)) as { projectId: string };
      projects.push(made.projectId);
    }
  });

  const rename = (name: string) =>
    act(app, PolisModuleDef, 'renamePolis', { polisId, name });
  const change = (name: string) =>
    act(app, ProjectsModuleDef, 'changeProject', {
      projectId: projects[0],
      name,
      reason: 'Уточнили',
    });
  it.each([
    [
      'одно имя, две регистрации',
      () => [register('Пекарня'), register('пекарня')],
      'POLIS_NAME_TAKEN',
    ],
    [
      'одно имя, регистрация и переименование',
      () => [register('Пекарня'), rename('Пекарня')],
      'POLIS_NAME_TAKEN',
    ],
    [
      'одно имя, два проекта',
      () => [create('Касса'), create('касса')],
      'PROJECT_NAME_TAKEN',
    ],
    [
      'одно имя, заведение и правка проекта',
      () => [create('Касса'), change('Касса')],
      'PROJECT_NAME_TAKEN',
    ],
  ] as const)(
    '%s — прошло одно, другому отказ правила',
    async (_, both, code) => {
      const results = await Promise.all(both());

      const passed = results.filter((res) => res.ok);
      expect(passed).toHaveLength(1);
      for (const res of results) if (!res.ok) expectErr(res, code);
    },
  );

  it('разные имена из разных приложений — целы все', async () => {
    const names = Array.from({ length: 12 }, (_, i) => `Компания ${10 + i}`);

    const results = await Promise.all(
      names.map((name) =>
        act(newApp(), PolisModuleDef, 'registerPolis', {
          name,
          leaderId: LEADER,
          basis: 'так решили',
        }),
      ),
    );

    for (const res of results) expectOk(res);
    expect(await list(app)).toEqual(['u7-dev', ...names]);
  });
});

describe('App.checkData', () => {
  it('число компаний; пустой каталог — 0', async () => {
    const app = newApp();
    expect(await app.checkData()).toBe(0);
    expectOk(
      await act(app, PolisModuleDef, 'registerPolis', {
        name: 'u7',
        leaderId: LEADER,
        basis: 'так решили',
      }),
    );
    expect(await app.checkData()).toBe(1);
  });

  it('каталога нет, файл битый — исключение с путём', async () => {
    const file = dir().file('polis.polis.json');
    await Bun.write(file, '[{"uuid":');
    await expect(newApp().checkData()).rejects.toThrow(
      `Файл компаний не читается: ${file}`,
    );
    dir().dispose();
    await expect(newApp().checkData()).rejects.toThrow(
      `Каталога данных нет: ${dir().path}`,
    );
  });
});
