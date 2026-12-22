import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  GetPolisHistoryUcDef,
  GetPolisUcDef,
  ListPolisesUcDef,
  PolisModuleDef,
  RegisterPolisUcDef,
  SetVoicePathUcDef,
} from '@polis/domain/polis/contract';
import { GuestCaller, UserCaller } from 'dmg-core';
import { Trace } from 'dmg-core/app';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  TestWorld,
  testUuid,
} from 'dmg-core/testing';
import { App } from './app';

// Приложение целиком: окружение → контекст, резолвер Caller, запуск и
// остановка реакций. Порты подменены, данные — во временном каталоге.
// Сценарий через модули — на мире тестов (`TestWorld` из
// dmg-core/testing): мир строит это же приложение над своими портами.

const USER = '5e3d1c2b-7a6f-4e8d-b9c0-a1f2e3d4c5b6';
const PRINCIPAL = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const T0 = Date.UTC(2026, 11, 23);
const REQ = Trace.fromRequest({ requestId: 'r-1' });
const CLI = Trace.fromRequest({ requestId: 'r-2', channel: { name: 'cli' } });
const HTTP = Trace.fromRequest({ requestId: 'r-3', channel: { name: 'http' } });

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'app-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function makeApp(): App {
  return new App(
    { mode: 'test', dataDir: dir },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => T0 },
  );
}

describe('App.start', () => {
  it('повторный start() без остановки — исключение; после остановки — можно', () => {
    const app = makeApp();
    const stop = app.start();
    expect(() => app.start()).toThrow();
    stop();
    expect(() => app.start()).not.toThrow();
  });
});

describe('App.callers', () => {
  it('нет идентичности — GuestCaller на любом канале', async () => {
    expect(
      expectOk(await makeApp().callers.resolve(undefined, CLI)),
    ).toBeInstanceOf(GuestCaller);
  });

  it('модуля пользователей нет, канал cli — по uuid UserCaller без ролей', async () => {
    const caller = expectOk(await makeApp().callers.resolve(USER, CLI));

    expect(caller).toBeInstanceOf(UserCaller);
    expect(caller.toLog()).toEqual({ kind: 'user', subjectId: USER });
    expect(caller instanceof UserCaller && caller.user.hasRole('admin')).toBe(
      false,
    );
  });

  it('модуля пользователей нет, uuid не с канала cli — исключение конфигурации', async () => {
    const app = makeApp();
    for (const trace of [REQ, HTTP]) {
      await expect(app.callers.resolve(USER, trace)).rejects.toThrow(
        'Резолвер Caller: uuid принимается только с канала cli',
      );
    }
  });

  it('заявка на делегирование — DELEGATION_DENIED disabled, не UserCaller', async () => {
    const claim = {
      principalId: PRINCIPAL,
      actorId: USER,
      delegationId: 'd-1',
    };

    const res = await makeApp().callers.resolve(USER, CLI, claim);

    expect(expectErr(res, 'DELEGATION_DENIED').payload).toEqual({
      reason: 'disabled',
    });
  });
});

describe('App на мире тестов', () => {
  it('сборка встаёт в мир: start и stop — через мир, человек по ключу — Caller резолвера', async () => {
    const world = await TestWorld.create({
      app: (ports) => new App({ mode: 'test', dataDir: dir }, ports),
      persons: { olga: {} },
      start: (app) => app.start(),
      caller: async (app, uuid) =>
        expectOk(await app.callers.resolve(uuid, CLI)),
    });
    try {
      const olga = await world.as('olga');

      expect(olga.toLog()).toEqual({
        kind: 'user',
        subjectId: testUuid('olga'),
      });
      expect(() => world.app.start()).toThrow();
    } finally {
      await world.stop();
    }
    expect(() => world.app.start()).not.toThrow();
  });
});

describe('App: polis → users', () => {
  const user = new UserCaller({ uuid: USER, hasRole: () => false });
  const guest = new GuestCaller();

  const register = (app: App, input: object, caller = user) =>
    app.api.dispatchByName<typeof RegisterPolisUcDef>(
      PolisModuleDef.name,
      { uc: RegisterPolisUcDef.name, input: input as { name: string } },
      caller,
      CLI,
    );

  /** Справочник людей — файл рядом с данными модулей. */
  const know = (uuid: string) =>
    Bun.write(
      join(dir, 'users.user.json'),
      JSON.stringify([{ uuid, name: 'Нурболат', createdAt: 0 }]),
    );

  it('регистрация спрашивает справочник; гость читает компанию с именем', async () => {
    await know(USER);
    const app = makeApp();
    expectOk(await register(app, { name: 'u7-dev' }));

    const polis = await app.api.dispatch(
      PolisModuleDef,
      GetPolisUcDef.command({ name: 'u7-dev' }),
      guest,
      CLI,
    );

    expect(expectOk(polis).leader).toEqual({
      personId: USER,
      name: 'Нурболат',
    });
  });

  it('операция пишется в лог — JSONL по дням в dataDir/oplog', async () => {
    await know(USER);
    const { polisId } = expectOk(await register(makeApp(), { name: 'u7-dev' }));

    const records = readFileSync(join(dir, 'oplog', '2026-12-23.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .filter((record) => record.op === 'registerPolis');

    expect(records).toEqual([
      expect.objectContaining({
        module: 'polis',
        kind: 'useCase',
        caller: { kind: 'user', subjectId: USER },
        input: { name: 'u7-dev' },
        result: { ok: true, output: { polisId } },
        writes: [
          expect.objectContaining({ aggregate: 'polis', uuid: polisId }),
        ],
      }),
    ]);
  });

  it('регистрация, путь, новый путь — гость видит действующий и обе редакции', async () => {
    await know(USER);
    const { polisId } = expectOk(await register(makeApp(), { name: 'u7-dev' }));
    // Каждый раз — новое приложение, как новый процесс: данные — с диска.
    for (const text of ['Полгода в компании.', 'Сдать стадию.']) {
      const command = SetVoicePathUcDef.command({ polisId, text });
      expectOk(
        await makeApp().api.dispatch(PolisModuleDef, command, user, CLI),
      );
    }

    const { api } = makeApp();
    const polis = await api.dispatch(
      PolisModuleDef,
      GetPolisUcDef.command({ polisId }),
      guest,
      CLI,
    );
    const history = await api.dispatch(
      PolisModuleDef,
      GetPolisHistoryUcDef.command({ polisId }),
      guest,
      CLI,
    );

    expect(expectOk(polis).voicePath?.text).toBe('Сдать стадию.');
    const { records } = expectOk(history);
    expect(records.map(({ no, by, text }) => [no, by.name, text])).toEqual([
      [1, 'Нурболат', 'u7-dev'],
      [2, 'Нурболат', 'Полгода в компании.'],
      [3, 'Нурболат', 'Сдать стадию.'],
    ]);
  });

  it('нет в справочнике, гость, свой день или автор, имя в две строки — отказ, компании нет', async () => {
    await know(PRINCIPAL);
    const app = makeApp();
    const rejected = [
      [await register(app, { name: 'a' }), 'POLIS_PERSON_UNKNOWN'],
      [
        await app.api.dispatch(
          PolisModuleDef,
          RegisterPolisUcDef.command({ name: 'a' }),
          guest,
          CLI,
        ),
        'UNAUTHORIZED',
      ],
      [await register(app, { name: 'a', at: 0 }), 'INPUT_VALIDATION'],
      [await register(app, { name: 'a', by: USER }), 'INPUT_VALIDATION'],
      [await register(app, { name: 'a\n  2  b' }), 'INPUT_VALIDATION'],
    ] as const;
    for (const [res, code] of rejected) {
      expect(res).toMatchObject({ ok: false, error: { code } });
    }

    const list = await app.api.dispatch(
      PolisModuleDef,
      ListPolisesUcDef.command({}),
      guest,
      CLI,
    );
    expect(expectOk(list)).toEqual([]);
  });
});
