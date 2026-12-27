import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  GetHistoryUcDef,
  HistoryModuleDef,
} from '@polis/domain/history/contract';
import {
  GetPolisUcDef,
  ListPolisesUcDef,
  PolisModuleDef,
  RegisterPolisUcDef,
  SetVoicePathUcDef,
} from '@polis/domain/polis/contract';
import type { AppUser } from '@polis/kernel';
import { GuestCaller, type PersonCaller, UserCaller } from 'dmg-core';
import { Trace } from 'dmg-core/app';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  TestWorld,
  testUuid,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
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

/** Кого знает сервис людей. */
const people = [
  person({ uuid: USER, name: 'Нурболат', telegramId: 1001 }),
  person({ uuid: PRINCIPAL, name: 'Вера', telegramId: 1002 }),
];

function makeApp(at = T0): App {
  return new App(
    { mode: 'test', dataDir: dir, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => at },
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

  it('сервис людей знает — с любого канала UserCaller', async () => {
    const app = makeApp();
    for (const trace of [CLI, REQ, HTTP]) {
      const caller = expectOk(await app.callers.resolve(USER, trace));

      expect(caller).toBeInstanceOf(UserCaller);
      expect(caller.toLog()).toEqual({ kind: 'user', subjectId: USER });
    }
  });

  it('сервис людей не знает — GuestCaller, а не человек на веру', async () => {
    const res = await makeApp().callers.resolve(testUuid('stranger'), CLI);
    expect(expectOk(res)).toBeInstanceOf(GuestCaller);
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
    const uuid = testUuid('olga');
    const olga = person({ uuid, name: 'Ольга', telegramId: 1003 });
    const world = await TestWorld.create({
      app: (ports) =>
        new App(
          { mode: 'test', dataDir: dir, users: { people: [olga] } },
          ports,
        ),
      persons: { olga: {} },
      start: (app) => app.start(),
      caller: async (app, uuid) =>
        expectOk(await app.callers.resolve(uuid, CLI)),
    });
    try {
      const caller = await world.as('olga');

      expect(caller.toLog()).toEqual({ kind: 'user', subjectId: uuid });
      expect(() => world.app.start()).toThrow();
    } finally {
      await world.stop();
    }
    expect(() => world.app.start()).not.toThrow();
  });
});

describe('App: polis → user', () => {
  const user = new UserCaller({ uuid: USER });
  const guest = new GuestCaller();

  const register = (
    app: App,
    input: object,
    caller: PersonCaller<AppUser> = user,
  ) =>
    app.dispatchByName<typeof RegisterPolisUcDef>(
      PolisModuleDef.name,
      {
        uc: RegisterPolisUcDef.name,
        input: {
          ...{ leaderId: USER, basis: 'так решили' },
          ...(input as { name: string }),
        },
      },
      caller,
      CLI,
    );

  it('гость читает компанию: руководитель — с именем из сервиса людей', async () => {
    const app = makeApp();
    expectOk(await register(app, { name: 'u7-dev' }));

    const polis = await app.dispatchByName(
      PolisModuleDef.name,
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
        input: { name: 'u7-dev', leaderId: USER, basis: 'так решили' },
        result: { ok: true, output: { polisId } },
        writes: [
          expect.objectContaining({ aggregate: 'polis', uuid: polisId }),
        ],
      }),
    ]);
  });

  it('регистрация, путь, новый путь — гость видит действующий и обе редакции', async () => {
    const { polisId } = expectOk(await register(makeApp(), { name: 'u7-dev' }));
    // Каждый раз — новое приложение, как новый процесс: данные — с диска.
    for (const text of ['Полгода в компании.', 'Сдать стадию.']) {
      const command = SetVoicePathUcDef.command({ polisId, text });
      expectOk(
        await makeApp().dispatchByName(PolisModuleDef.name, command, user, CLI),
      );
    }

    const app = makeApp();
    const polis = await app.dispatchByName(
      PolisModuleDef.name,
      GetPolisUcDef.command({ polisId }),
      guest,
      CLI,
    );
    const history = await app.dispatchByName(
      HistoryModuleDef.name,
      GetHistoryUcDef.command({ objectId: polisId }),
      guest,
      CLI,
    );

    expect(expectOk(polis).voicePath?.text).toBe('Сдать стадию.');
    const at = T0;
    const by = { personId: USER, name: 'Нурболат' };
    const [first, second] = ['Полгода в компании.', 'Сдать стадию.'];
    const path = { kind: 'voicePath', at, by };
    expect<unknown>(expectOk(history)).toEqual({
      object: 'polis',
      records: [
        {
          ...{ no: 1, kind: 'registered', at, by, person: by, name: 'u7-dev' },
          basis: { text: 'так решили', at },
        },
        { no: 2, ...path, voicePath: first, was: { voicePath: null } },
        { no: 3, ...path, voicePath: second, was: { voicePath: first } },
      ],
    });
  });

  it('сервис людей не знает, гость, свой день или автор, имя в две строки — отказ, компании нет', async () => {
    const app = makeApp();
    const stranger = await app.callers.resolve(testUuid('stranger'), CLI);
    const rejected = [
      [await register(app, { name: 'a' }, expectOk(stranger)), 'UNAUTHORIZED'],
      [await register(app, { name: 'a' }, guest), 'UNAUTHORIZED'],
      [await register(app, { name: 'a', at: 0 }), 'INPUT_VALIDATION'],
      [await register(app, { name: 'a', by: USER }), 'INPUT_VALIDATION'],
      [await register(app, { name: 'a\n  2  b' }), 'INPUT_VALIDATION'],
    ] as const;
    for (const [res, code] of rejected) {
      expect(res).toMatchObject({ ok: false, error: { code } });
    }

    const list = await app.dispatchByName(
      PolisModuleDef.name,
      ListPolisesUcDef.command({}),
      guest,
      CLI,
    );
    expect(expectOk(list)).toEqual([]);
  });
});

describe('App: путь людей в компании', () => {
  const VERA = PRINCIPAL;
  const leader = { personId: USER, name: 'Нурболат' };
  const vera = { personId: VERA, name: 'Вера' };
  const day = (month: number, date: number) => Date.UTC(2027, month - 1, date);

  let polisId: string;
  beforeEach(async () => {
    const input = {
      ...{ name: 'u7-dev', description: 'Живём как полис' },
      ...{ leaderId: USER, basis: 'так решили' },
    };
    const res = await run('registerPolis', input, USER, T0);
    polisId = (expectOk(res) as { polisId: string }).polisId;
  });

  /** Каждый шаг — новое приложение в свой день: данные — с диска. */
  const run = (uc: string, input: object, by: string, at: number) =>
    makeApp(at).dispatchByName(
      PolisModuleDef.name,
      { uc, input },
      new UserCaller({ uuid: by }),
      CLI,
    );

  /** Шаг Нурболата о Вере. */
  const lead = async (uc: string, at: number, basis: string, extra = {}) =>
    expectOk(
      await run(uc, { polisId, personId: VERA, basis, ...extra }, USER, at),
    );

  const ask = async <D extends typeof GetPolisUcDef | typeof ListPolisesUcDef>(
    def: D,
    input: object,
  ) =>
    expectOk(
      await makeApp().dispatchByName<D>(
        PolisModuleDef.name,
        { uc: def.name, input: input as never },
        new GuestCaller(),
        CLI,
      ),
    );

  /** Записи компании: у каждого вида свои поля. */
  const history = async (input: object = {}): Promise<readonly object[]> =>
    expectOk(
      await makeApp().dispatchByName(
        HistoryModuleDef.name,
        GetHistoryUcDef.command({ objectId: polisId, ...input }),
        new GuestCaller(),
        CLI,
      ),
    ).records;

  it('гость получает всё, что показывает пример SC-3', async () => {
    const before = 'Полгода в компании.';
    const path = 'Сдать стадию.\nРешает руководитель.';
    expectOk(await run('setVoicePath', { polisId, text: before }, USER, T0));
    await lead('acceptMember', day(1, 10), 'ведёт стадию 2', { voice: false });
    const second = { polisId, text: path };
    expectOk(await run('setVoicePath', second, USER, day(2, 1)));
    await lead('grantVoice', day(3, 2), 'стадия принята');
    const third = { polisId, record: 6, basis: 'стадия 2 принята' };
    expectOk(await run('correctBasis', third, USER, day(3, 3)));
    await lead('revokeVoice', day(3, 14), 'пауза по просьбе Веры');

    expect(await ask(ListPolisesUcDef, {})).toEqual([
      {
        polisId,
        name: 'u7-dev',
        kind: 'company',
        since: T0,
        leader,
        withVoice: 1,
        withoutVoice: 1,
      },
    ]);
    expect(await ask(GetPolisUcDef, { polisId })).toEqual({
      polisId,
      name: 'u7-dev',
      kind: 'company',
      departments: [],
      companies: [],
      inside: [],
      description: { text: 'Живём как полис', since: T0 },
      since: T0,
      leader,
      voicePath: { text: path, since: day(2, 1) },
      members: [
        {
          person: leader,
          since: T0,
          voice: true,
          voiceSince: T0,
          organizerSince: T0,
        },
        { person: vera, since: day(1, 10), voice: false },
      ],
    });
    const by = leader;
    const described = { description: 'Живём как полис' };
    const said = (text: string, at: number) => ({ basis: { text, at } });
    expect(await history()).toEqual([
      {
        ...{ no: 1, kind: 'registered', at: T0, by, person: leader },
        ...{ name: 'u7-dev', ...said('так решили', T0) },
      },
      {
        ...{ no: 2, kind: 'described', at: T0, by },
        ...{ ...described, was: { description: null } },
      },
      {
        ...{ no: 3, kind: 'voicePath', at: T0, by },
        ...{ voicePath: before, was: { voicePath: null } },
      },
      {
        ...{ no: 4, kind: 'accepted', at: day(1, 10), by, person: vera },
        ...{ voice: false, ...said('ведёт стадию 2', day(1, 10)) },
      },
      {
        ...{ no: 5, kind: 'voicePath', at: day(2, 1), by },
        ...{ voicePath: path, was: { voicePath: before } },
      },
      {
        ...{ no: 6, kind: 'voiceGranted', at: day(3, 2), by, person: vera },
        basis: {
          ...{ text: 'стадия 2 принята', at: day(3, 3) },
          previous: [{ text: 'стадия принята', at: day(3, 2) }],
        },
      },
      {
        ...{ no: 7, kind: 'wordsCorrected', at: day(3, 3), by },
        ...{ record: 6, field: 'basis', text: 'стадия 2 принята' },
        was: { text: 'стадия принята' },
      },
      {
        ...{ no: 8, kind: 'voiceRevoked', at: day(3, 14), by, person: vera },
        ...said('пауза по просьбе Веры', day(3, 14)),
      },
    ]);
  });

  it('в файле компании — как сейчас, а не история: записей нет', async () => {
    await lead('acceptMember', day(1, 1), 'дизайн', { voice: false });
    await lead('grantVoice', day(1, 2), 'сдала');
    const named = { polisId, name: 'u7' };
    expectOk(await run('renamePolis', named, USER, day(1, 3)));

    const stored = JSON.parse(
      readFileSync(join(dir, 'polis.polis.json'), 'utf8'),
    );

    expect(stored).toEqual([
      {
        uuid: polisId,
        version: 3,
        createdAt: T0,
        updatedAt: day(1, 3),
        name: 'u7',
        formerNames: ['u7-dev'],
        description: { text: 'Живём как полис', since: T0 },
        leaderId: USER,
        members: [
          { personId: USER, since: T0, voiceSince: T0, organizerSince: T0 },
          { personId: VERA, since: day(1, 1), voiceSince: day(1, 2) },
        ],
        lastRecord: 5,
      },
    ]);
  });

  it('приём, голос, снятие, исключение, снова приём, выход — состав и история', async () => {
    await lead('acceptMember', day(1, 1), 'дизайн', { voice: false });
    await lead('grantVoice', day(1, 2), 'сдала');
    await lead('revokeVoice', day(1, 3), 'пауза');
    await lead('excludeMember', day(1, 4), 'пропала');
    await lead('acceptMember', day(1, 5), 'вернулась', { voice: true });
    const joined = await ask(GetPolisUcDef, { polisId });
    expect(joined.members.at(-1)).toEqual({
      person: vera,
      since: day(1, 5),
      voice: true,
      voiceSince: day(1, 5),
    });

    expectOk(await run('leavePolis', { polisId }, VERA, day(1, 6)));

    const after = await ask(GetPolisUcDef, { polisId });
    expect(after.members.map((m) => m.person)).toEqual([leader]);
    const by = leader;
    expect(await history({ personId: VERA })).toMatchObject([
      { no: 3, kind: 'accepted', by, basis: { text: 'дизайн' } },
      { no: 4, kind: 'voiceGranted', by, basis: { text: 'сдала' } },
      { no: 5, kind: 'voiceRevoked', by, basis: { text: 'пауза' } },
      { no: 6, kind: 'excluded', by, basis: { text: 'пропала' } },
      { no: 7, kind: 'accepted', by, basis: { text: 'вернулась' } },
      { no: 8, kind: 'left', at: day(1, 6), by: vera, person: vera },
    ]);
  });

  it('в прежнем файле организатор без голоса — читается; дать голос и вывести можно', async () => {
    await lead('acceptMember', day(1, 1), 'дизайн', { voice: true });
    await lead('addOrganizer', day(1, 2), 'ведёт проекты');
    const file = join(dir, 'polis.polis.json');
    const [stored] = JSON.parse(readFileSync(file, 'utf8'));
    delete stored.members[1].voiceSince;
    const before = JSON.stringify([stored]);
    writeFileSync(file, before);
    const shown = async () =>
      (await ask(GetPolisUcDef, { polisId })).members.at(-1);
    const written = {
      ...{ person: vera, since: day(1, 1), voice: false },
      organizerSince: day(1, 2),
    };
    expect(await shown()).toEqual(written);

    await lead('grantVoice', day(1, 3), 'сдала');
    expect(await shown()).toEqual({
      ...{ ...written, voice: true, voiceSince: day(1, 3) },
    });

    writeFileSync(file, before);
    await lead('removeOrganizer', day(1, 4), 'отпуск');
    expect(await shown()).toEqual({
      ...{ person: vera, since: day(1, 1), voice: false },
    });
  });

  it('имя, описание, причина выхода исправлены — прежние на виду', async () => {
    expectOk(
      await run('renamePolis', { polisId, name: 'u7' }, USER, day(1, 1)),
    );
    const taken = await run(
      'registerPolis',
      { name: 'U7-dev', leaderId: VERA, basis: 'так решили' },
      VERA,
      day(1, 2),
    );
    expect(taken).toMatchObject({ error: { code: 'POLIS_NAME_TAKEN' } });
    const description = 'Делаем приложения';
    const described = { polisId, description };
    expectOk(await run('describePolis', described, USER, day(1, 3)));
    await lead('acceptMember', day(1, 4), 'дизайн', { voice: false });
    const left = { polisId, basis: 'переезд' };
    expectOk(await run('leavePolis', left, VERA, day(1, 5)));
    const reason = { polisId, record: 6, basis: 'учёба' };
    const foreign = await run('correctBasis', reason, USER, day(1, 6));
    expect(foreign).toMatchObject({ error: { code: 'ACCESS_DENIED' } });
    expectOk(await run('correctBasis', reason, VERA, day(1, 7)));

    const polis = await ask(GetPolisUcDef, { name: 'u7' });
    expect(polis).toMatchObject({
      polisId,
      name: 'u7',
      description: { text: description, since: day(1, 3) },
    });
    expect(await ask(GetPolisUcDef, { name: 'u7-dev' })).toEqual(polis);
    expect(await history()).toMatchObject([
      { kind: 'registered', name: 'u7-dev' },
      { kind: 'described', description: 'Живём как полис' },
      { kind: 'renamed', name: 'u7', was: { name: 'u7-dev' } },
      { kind: 'described', description },
      { kind: 'accepted', basis: { text: 'дизайн' } },
      {
        kind: 'left',
        basis: {
          ...{ text: 'учёба', at: day(1, 7) },
          previous: [{ text: 'переезд', at: day(1, 5) }],
        },
      },
      { kind: 'wordsCorrected', by: vera, was: { text: 'переезд' } },
    ]);
  });
});
