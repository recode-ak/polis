import { beforeEach, describe, expect, it } from 'bun:test';
import { ListAppsUcDef } from '@polis/domain/apps/contract';
import {
  GetHistoryUcDef,
  HistoryModuleDef,
} from '@polis/domain/history/contract';
import {
  GetPolisUcDef,
  ListPolisesUcDef,
  PolisModuleDef,
} from '@polis/domain/polis/contract';
import {
  type Caller,
  GuestCaller,
  type Identified,
  ModuleDef,
  SystemCaller,
  Trace,
  UseCaseDef,
  UserCaller,
} from 'dmg-core';
import { ApiApp, remoteModule } from 'dmg-core/app';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  testAppContext,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import * as v from 'valibot';
import { App } from './app';

// Приложение-хозяин полиса — приложение целиком, данные на диске. Каждый шаг —
// новое приложение, как новый процесс.

const dir = useTempDir('app-owner-');
const T0 = Date.UTC(2026, 11, 26);
const T1 = Date.UTC(2026, 11, 27);
const [LEADER, VERA] = [testUuid('nurbolat'), testUuid('vera')];
const leader = { personId: LEADER, name: 'Нурболат' };
const people = [
  person({ uuid: LEADER, name: 'Нурболат', telegramId: 1001 }),
  person({ uuid: VERA, name: 'Вера', telegramId: 1002 }),
  person({ uuid: testUuid('ermek'), name: 'Ермек', telegramId: 1003 }),
];

const send = (
  module: string,
  command: { uc: string; input: object },
  caller: Caller<Identified> = new GuestCaller(),
  at = T1,
  app = 'cli',
) =>
  new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => at },
  ).dispatchByName(
    module,
    command,
    caller,
    Trace.fromRequest({
      requestId: crypto.randomUUID(),
      channel: { name: app },
    }),
  );

const act = (uc: string, input: object, by = LEADER, at = T1) =>
  send(PolisModuleDef.name, { uc, input }, new UserCaller({ uuid: by }), at);
const made = async (uc: string, input: object) =>
  (expectOk(await act(uc, input, LEADER, T0)) as { polisId: string }).polisId;

const ask = async (polisId: string) =>
  v.parse(
    GetPolisUcDef.output,
    expectOk(
      await send(PolisModuleDef.name, GetPolisUcDef.command({ polisId })),
    ),
  );
const list = async () =>
  v.parse(
    ListPolisesUcDef.output,
    expectOk(await send(PolisModuleDef.name, ListPolisesUcDef.command({}))),
  );
const history = async (objectId: string) => {
  const command = GetHistoryUcDef.command({ objectId });
  const answer = expectOk(await send(HistoryModuleDef.name, command));
  return v.parse(GetHistoryUcDef.output, answer);
};

const as = (uuid: string) => new UserCaller<Identified>({ uuid });
const COMPANY = { name: 'gis-expert', leaderId: LEADER, basis: 'своё дело' };
const SCHOOL = {
  ...{ kind: 'project', name: 'U7 School', basis: 'учим людей' },
  leaderId: VERA,
};
const choose = (polisId: string, ownerApp: string, by = LEADER) =>
  act('setOwnerApp', { polisId, ownerApp, basis: 'занятия там' }, by);

const files = () =>
  Promise.all(
    ['polis.polis.json', 'events.json'].map((name) =>
      Bun.file(dir().file(name)).text(),
    ),
  );

let gis: string;
beforeEach(async () => {
  gis = await made('registerPolis', { ...COMPANY, ownerApp: 'polis' });
});

describe('App: приложение-хозяин', () => {
  it('назван при заведении: в ответе о полисе, в списке и в первой записи; имена — из listApps', async () => {
    const school = await made('foundPolis', {
      ...{ parentId: gis, ...SCHOOL },
      ownerApp: 'open-school',
    });

    expect((await ask(school)).ownerApp).toBe('open-school');
    expect(await list()).toMatchObject([
      { polisId: gis, ownerApp: 'polis' },
      { polisId: school, ownerApp: 'open-school' },
    ]);
    expect((await history(school)).records).toMatchObject([
      { kind: 'registered', ownerApp: 'open-school' },
    ]);
    const apps = expectOk(await send('apps', ListAppsUcDef.command({})));
    expect(apps).toMatchObject({
      apps: [
        { name: 'polis' },
        { name: 'open-users' },
        { name: 'open-school' },
        { name: 'u7-dev' },
      ],
    });
  });

  it('у родителя назван, у вложенного нет — у вложенного его нет', async () => {
    const school = await made('foundPolis', { parentId: gis, ...SCHOOL });

    expect((await ask(school)).ownerApp).toBeUndefined();
    const parent = await ask(gis);
    expect(parent.ownerApp).toBe('polis');
    expect(parent.inside[0]).toMatchObject({ polisId: school });
    expect(parent.inside[0]?.ownerApp).toBeUndefined();
    const [registered] = (await history(school)).records;
    expect(registered).not.toHaveProperty('ownerApp');
  });

  it('смена: в истории — прежний, новый, автор и причина; причину исправляют', async () => {
    expectOk(await choose(gis, 'u7-dev'));
    expect((await ask(gis)).ownerApp).toBe('u7-dev');
    const said = { text: 'занятия там', at: T1 };
    const changed = {
      ...{ kind: 'ownerAppSet' as const, no: 2, at: T1, by: leader },
      ...{ ownerApp: 'u7-dev', was: { ownerApp: 'polis' } },
    };
    expect((await history(gis)).records[1]).toEqual({
      ...changed,
      basis: said,
    });

    const fixed = { polisId: gis, record: 2, basis: 'ведём там' };
    expectOk(await act('correctBasis', fixed, LEADER, T1 + 1));

    expect((await history(gis)).records[1]).toEqual({
      ...changed,
      basis: { text: 'ведём там', at: T1 + 1, previous: [said] },
    });
  });

  it('не организатор, без причины, не из списка, уже этот — отказ, файлы прежние', async () => {
    const before = await files();

    expectErr(await choose(gis, 'u7-dev', VERA), 'ACCESS_DENIED');
    const silent = { polisId: gis, ownerApp: 'u7-dev' };
    expectErr(await act('setOwnerApp', silent), 'INPUT_VALIDATION');
    expectErr(await choose(gis, 'openschool'), 'INPUT_VALIDATION');
    expectErr(await choose(gis, 'polis'), 'POLIS_OWNER_APP_SAME');
    const wrong = { ...COMPANY, name: 'Чужая', ownerApp: 'openschool' };
    expectErr(await act('registerPolis', wrong), 'INPUT_VALIDATION');

    expect(await files()).toEqual(before);
  });
});

describe('App: полис меняет только хозяин', () => {
  const SCHOOL_APP = 'open-school';
  const ERMEK = testUuid('ermek');
  const nobody = new SystemCaller<Identified>({
    ...{ module: 'lessons', kind: 'job', name: 'endSilent' },
  });
  const from = (
    app: string,
    path: string,
    input: object,
    caller: Caller<Identified> = new UserCaller({ uuid: VERA }),
  ) => {
    const [module = '', uc = ''] = path.split('.');
    return send(module, { uc, input }, caller, T1, app);
  };

  let school: string;
  beforeEach(async () => {
    const founding = { parentId: gis, ...SCHOOL, ownerApp: SCHOOL_APP };
    school = await made('foundPolis', founding);
  });

  it('проект закрывает хозяин его полиса; у компании хозяин другой — люди всё равно в ней', async () => {
    const own = { polisId: gis, ownPolisId: school };
    const input = { ...own, name: 'U7 School', result: 'Учит' };
    const project = expectOk(
      await send('projects', { uc: 'createProject', input }, as(LEADER)),
    ) as { projectId: string };
    const stop = { projectId: project.projectId, reason: 'Передумали' };
    const before = await files();

    const alien = await from('polis', 'projects.stopProject', stop);
    const { payload } = expectErr(alien, 'POLIS_OWNER_APP_OTHER');
    expect(payload).toEqual({ ownerApp: SCHOOL_APP });
    expect(await files()).toEqual(before);

    expectOk(await from(SCHOOL_APP, 'projects.stopProject', stop));
    expect((await ask(school)).closed).toBeDefined();
    const parent = await ask(gis);
    expect(parent.ownerApp).toBe('polis');
    expect(parent.members.map(({ person }) => person.personId)).toEqual([
      ...[LEADER, VERA],
    ]);
  });

  it('хозяин сам прекратил участие и назвал итог: новый процесс видит и то и другое, автор — приложение', async () => {
    const about = { polisId: school, personId: ERMEK };
    const add = { ...about, basis: 'оплатил' };
    const silent = { ...about, basis: '30 дней без занятий' };
    const outcome = { ...silent, outcome: 'Не закончил' };
    const alone = (uc: string, input: object, app = SCHOOL_APP) =>
      from(app, `polis.${uc}`, input, nobody);
    expectOk(await alone('addParticipant', add));
    const before = await files();
    for (const app of ['polis', 'cli']) {
      expectErr(await alone('setOutcome', outcome, app), 'ACCESS_DENIED');
    }
    const speechless = { ...outcome, basis: undefined };
    expectErr(await alone('setOutcome', speechless), 'POLIS_BASIS_REQUIRED');
    expect(await files()).toEqual(before);
    expectOk(await alone('endParticipation', silent));
    expectOk(await alone('setOutcome', outcome));

    const command = { uc: 'getParticipants', input: { polisId: school } };
    const { participants } = expectOk(await send('polis', command)) as {
      participants: object[];
    };
    expect(JSON.parse(JSON.stringify(participants))).toMatchObject([
      {
        periods: [{ gone: { how: 'ended', basis: '30 дней без занятий' } }],
        outcome: { text: 'Не закончил', at: T1, app: SCHOOL_APP },
      },
    ]);
    const { records } = await history(school);
    expect(records.map(({ kind, by, app }) => [kind, by, app])).toEqual([
      ['registered', leader, undefined],
      ['participantAdded', undefined, SCHOOL_APP],
      ['participationEnded', undefined, SCHOOL_APP],
      ['outcomeSet', undefined, SCHOOL_APP],
    ]);
  });

  it('итог, записанный до приложения без человека, читается: автор — человек', async () => {
    const about = { polisId: school, personId: ERMEK };
    const path = 'polis.polis.json';
    expectOk(await from(SCHOOL_APP, 'polis.addParticipant', about));
    const outcome = { ...about, outcome: 'Прошёл' };
    expectOk(await from(SCHOOL_APP, 'polis.setOutcome', outcome));
    const stored = await Bun.file(dir().file(path)).text();
    expect(JSON.stringify(JSON.parse(stored))).toContain(
      JSON.stringify({ text: 'Прошёл', at: T1, by: VERA }),
    );
    const command = { uc: 'getParticipants', input: { polisId: school } };
    expect(expectOk(await send('polis', command))).toMatchObject({
      participants: [{ outcome: { by: { personId: VERA, name: 'Вера' } } }],
    });
  });
});

describe('App: прежние данные', () => {
  it('записи без хозяина читаются, чтение файлов не меняет', async () => {
    // Файлы, какими их оставил сервис до хозяина: поля в них нет вовсе.
    for (const name of ['polis.polis.json', 'events.json']) {
      const text = await Bun.file(dir().file(name)).text();
      const old = text.replace(/,\s*"ownerApp":\s*"polis"/, '');
      await Bun.write(dir().file(name), old);
    }
    const before = await files();
    expect(before.join()).not.toContain('ownerApp');

    expect((await ask(gis)).ownerApp).toBeUndefined();
    expect((await list())[0]?.ownerApp).toBeUndefined();
    const [registered] = (await history(gis)).records;
    expect(registered).not.toHaveProperty('ownerApp');
    expect(await files()).toEqual(before);

    expectOk(await choose(gis, 'polis'));
    expect((await history(gis)).records[1]).toMatchObject({
      ...{ ownerApp: 'polis', was: { ownerApp: null } },
    });
  });

  it('хозяин, которого убрали из списка, читается, и его можно сменить', async () => {
    for (const name of ['polis.polis.json', 'events.json']) {
      const text = await Bun.file(dir().file(name)).text();
      const gone = text.replace(/("ownerApp":\s*)"polis"/, '$1"old-app"');
      await Bun.write(dir().file(name), gone);
    }

    expect((await ask(gis)).ownerApp).toBe('old-app');
    expect(await list()).toMatchObject([{ ownerApp: 'old-app' }]);
    const { records } = await history(gis);
    expect(records).toMatchObject([{ ownerApp: 'old-app' }]);

    expectOk(await choose(gis, 'u7-dev'));
    expect((await history(gis)).records[1]).toMatchObject({
      was: { ownerApp: 'old-app' },
    });
  });
});

/** Ответы, какими их ждёт приложение на теге `v0.8.0`: короткая копия схем. */
const Person = v.object({ personId: v.string(), name: v.optional(v.string()) });
const Edition = v.optional(v.object({ text: v.string(), since: v.number() }));
const Members = v.array(
  v.object({
    person: Person,
    since: v.number(),
    voice: v.boolean(),
    voiceSince: v.optional(v.number()),
    organizerSince: v.optional(v.number()),
  }),
);
const Parent = v.optional(v.object({ polisId: v.string(), name: v.string() }));
const OldPolis = v.object({
  polisId: v.string(),
  name: v.string(),
  kind: v.string(),
  parent: Parent,
  description: Edition,
  since: v.number(),
  leader: Person,
  voicePath: Edition,
  members: Members,
  inside: v.array(
    v.object({
      polisId: v.string(),
      name: v.string(),
      kind: v.string(),
      parentId: v.string(),
      members: v.optional(Members),
    }),
  ),
});
const OldList = v.array(
  v.object({
    polisId: v.string(),
    name: v.string(),
    kind: v.string(),
    parentId: v.optional(v.string()),
    since: v.number(),
    leader: Person,
    withVoice: v.number(),
    withoutVoice: v.number(),
  }),
);
const Basis = v.object({
  text: v.string(),
  at: v.number(),
  previous: v.optional(v.array(v.object({ text: v.string(), at: v.number() }))),
});
const RecordFields = {
  no: v.number(),
  at: v.number(),
  app: v.optional(v.string()),
  by: v.optional(Person),
};
/** Остальные виды `v0.8.0`: их поля хозяина не касаются. */
const oldRecord = <const K extends string>(kind: K) =>
  v.object({ kind: v.literal(kind), ...RecordFields });
const OldHistory = v.object({
  object: v.literal('polis'),
  records: v.array(
    v.variant('kind', [
      v.object({
        kind: v.literal('registered'),
        ...RecordFields,
        name: v.string(),
        person: Person,
        polisKind: v.optional(v.string()),
        parent: Parent,
        basis: v.optional(Basis),
      }),
      oldRecord('described'),
      oldRecord('voicePath'),
      oldRecord('renamed'),
      oldRecord('accepted'),
      oldRecord('voiceGranted'),
      oldRecord('voiceRevoked'),
      oldRecord('excluded'),
      oldRecord('left'),
      oldRecord('organizerAdded'),
      oldRecord('organizerRemoved'),
      oldRecord('leaderChanged'),
      oldRecord('wordsCorrected'),
    ]),
  ),
});

describe('App: приложение на теге v0.8.0', () => {
  it('полис, заведённый с хозяином: полис, список и история проходят прежние схемы, поля нет', async () => {
    const founding = { parentId: gis, ...SCHOOL, ownerApp: 'open-school' };
    await made('foundPolis', founding);

    const answers = [
      v.parse(OldPolis, await ask(gis)),
      v.parse(OldList, await list()),
      v.parse(OldHistory, await history(gis)),
    ];

    expect(answers).toMatchObject([
      { name: 'gis-expert', inside: [{ name: 'U7 School' }] },
      [{ name: 'gis-expert' }, { name: 'U7 School' }],
      { records: [{ kind: 'registered', name: 'gis-expert' }] },
    ]);
    expect(JSON.stringify(answers)).not.toContain('ownerApp');
  });

  it('хозяина сменили — прежняя схема отказывает во всей истории, полис и список читаются', async () => {
    expectOk(await choose(gis, 'u7-dev'));

    const parsed = v.safeParse(OldHistory, await history(gis));

    expect(parsed.success).toBe(false);
    expect(parsed.issues?.map((issue) => v.getDotPath(issue))).toEqual([
      'records.1.kind',
    ]);
    expect(v.is(OldPolis, await ask(gis))).toBe(true);
    expect(v.is(OldList, await list())).toBe(true);
  });

  it('подключение на прежнем теге: история полиса после смены хозяина — SERVER_INTERNAL', async () => {
    const { name, label, description, type, policy, input } = GetHistoryUcDef;
    const OldGetHistoryUcDef = UseCaseDef.define({
      ...{ name, label, description, type, policy, input },
      aggregate: HistoryModuleDef.aggregates[0],
      callers: ['guest', 'user', 'system'],
      output: OldHistory,
      errors: [],
    });
    const OldHistoryModuleDef = ModuleDef.define({
      ...{ name: 'history', label: 'История', description: 'Как в v0.8.0' },
      external: true,
      ...{ dependsOn: [], aggregates: [], reactions: [], jobs: [] },
      useCases: [OldGetHistoryUcDef],
    });
    const { app } = testAppContext();
    const api = new ApiApp<Identified>(app, [
      {
        def: OldHistoryModuleDef,
        create: (deps) =>
          remoteModule(
            OldHistoryModuleDef,
            {
              // Договор другой версии: ответ нынешнего сервиса как есть.
              dispatch: (command, caller) =>
                send(HistoryModuleDef.name, command, caller) as never,
            },
            deps,
          ),
      },
    ]);
    const askOld = () =>
      api.dispatch(
        OldHistoryModuleDef,
        OldGetHistoryUcDef.command({ objectId: gis }),
        new GuestCaller(),
        testTrace(),
      );
    const [registered] = expectOk(await askOld()).records;
    expect(registered).toMatchObject({
      kind: 'registered',
      name: 'gis-expert',
    });
    expect(registered).not.toHaveProperty('ownerApp');

    expectOk(await choose(gis, 'u7-dev'));

    expectErr(await askOld(), 'SERVER_INTERNAL');
  });
});
