import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import {
  type DomainError,
  GuestCaller,
  ModuleDef,
  type Result,
  UseCaseDef,
  UserCaller,
} from 'dmg-core';
import {
  ApiApp,
  HttpCommandTransport,
  ModuleApi,
  remoteModule,
} from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  TEST_NOW,
  testAppContext,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import * as v from 'valibot';
import { consumer } from './consumer.fixture';
import { GetHistoryUcDef, HistoryModuleDef } from './history';
import { project } from './index';
import { LiveService, TOLD } from './live-service.fixture';
import { PolisErrors, PolisModuleDef, RevokeVoiceUcDef } from './polis';

// Приложение на живом сервисе: настоящий HTTP на этой же машине.

const [ANNA, BORIS, VERA] = [testUuid(1), testUuid(2), testUuid(3)];
const STRANGER = testUuid(9);

const dir = useTempDir('open-polis-');
let service: LiveService;
let polisId: string;

beforeEach(async () => {
  service = new LiveService(dir().path, {
    people: [
      person({ uuid: ANNA, name: 'Анна', telegramId: 1 }),
      person({ uuid: BORIS, name: 'Борис', telegramId: 2 }),
      person({ uuid: VERA, name: 'Вера', telegramId: 3 }),
    ],
  });
  const input = {
    ...{ name: 'Мастерская', description: 'Чиним мебель' },
    ...{ leaderId: ANNA, basis: 'Пример', ownerApp: 'open-school' },
  };
  const made = await service.act(ANNA, 'registerPolis', input);
  ({ polisId } = made as { polisId: string });
});
afterEach(() => service.down());

const live = () => consumer({ url: service.url, app: 'shop' });

describe('polis({ url, app }) — живой сервис', () => {
  it('смена источника: заведённая операциями и та же в памяти отвечают одинаково', async () => {
    const lead = (uc: string, input: object) =>
      service.act(ANNA, uc, { polisId, ...input });
    await lead('setVoicePath', { text: 'Сделать дело.' });
    const accept = { basis: 'Пример' };
    await lead('acceptMember', { ...accept, personId: BORIS, voice: true });
    await lead('acceptMember', { ...accept, personId: VERA, voice: false });

    const memory = consumer({
      companies: [
        {
          polisId,
          name: 'Мастерская',
          description: 'Чиним мебель',
          voicePath: 'Сделать дело.',
          ownerApp: 'open-school',
          leader: { personId: ANNA, name: 'Анна' },
          members: [
            { personId: BORIS, name: 'Борис', voice: true },
            { personId: VERA, name: 'Вера', voice: false },
          ],
          since: TEST_NOW,
        },
      ],
    });
    const answers = async (app: typeof memory) => [
      expectOk(await app.polis({ polisId })),
      expectOk(await app.polis({ name: 'Мастерская' })),
      expectOk(await app.history(polisId)),
      expectOk(await app.list()),
      expectOk(await app.apps()),
    ];

    const served = await answers(live());
    const owned = { ownerApp: 'open-school' };
    expect(served).toMatchObject([
      owned,
      owned,
      { records: [{ kind: 'registered', ...owned }, {}, {}, {}, {}] },
      [owned],
      {},
    ]);
    expect(await answers(memory)).toStrictEqual(served);
  });

  it('запись от имени приложения: в ответе app, а не by; слова её человеку не исправить', async () => {
    const path = `${dir().path}/events.json`;
    const about = { personId: BORIS, voice: false, basis: '30 дней занятий' };
    const accepted = {
      ...{ uuid: testUuid('row'), objectId: polisId },
      ...{ event: 'polis.polis.accepted', no: 3, at: TEST_NOW },
      ...{ app: 'open-school', ...about },
    };
    const rows = await Bun.file(path).json();
    await Bun.write(path, JSON.stringify([...rows, accepted]));

    const { records } = expectOk(await live().history(polisId));

    expect(records.map(({ by, app }) => [by?.name, app])).toEqual([
      ['Анна', undefined],
      ['Анна', undefined],
      [undefined, 'open-school'],
    ]);
    expect(records.at(-1)).toStrictEqual({
      ...{ kind: 'accepted', no: 3, at: TEST_NOW, app: 'open-school' },
      ...{ person: { personId: BORIS, name: 'Борис' }, voice: false },
      basis: { text: '30 дней занятий', at: TEST_NOW },
    });
    const fix = { polisId, record: 3, basis: 'иначе' };
    const res = await live().ask('polis', 'correctBasis', fix, ANNA);
    expectErr(res as Result<unknown, DomainError>, 'ACCESS_DENIED');
  });

  it('проекты и работа: заведённые у сервиса и те же в памяти отвечают одинаково', async () => {
    const lead = (uc: string, input: object, module = 'projects') =>
      service.act(ANNA, uc, input, module);
    /** Руководитель проекта: план и ход стадий — его. */
    const work = (uc: string, input: object) =>
      service.act(BORIS, uc, input, 'projects');
    const member = { polisId, personId: BORIS, voice: false, basis: 'Пример' };
    await lead('acceptMember', member, 'polis');
    const plan = {
      polisId,
      name: 'Сайт',
      result: 'Заказы приходят с сайта',
      managerId: BORIS,
      customer: 'Частная клиника',
    };
    const made = await lead('createProject', plan);
    const { projectId } = made as { projectId: string };
    const stage = { result: 'Готово', check: 'Посмотреть' };
    for (const name of ['Замысел', 'Форма']) {
      await work('addStage', { projectId, name, ...stage });
    }
    const first = { projectId, stage: 1 };
    await work('startStage', first);
    const submitted = { ...first, ready: 'Пример', where: 'Пример' };
    await work('submitStage', submitted);
    await lead('acceptStage', { ...first, words: 'Пример', basis: 'own' });
    await work('startStage', { projectId, stage: 2 });

    const minute = (n: number) => TEST_NOW + n * 60_000;
    const row = (at: number, fields: object) =>
      `${JSON.stringify({
        uuid: `строка-${at}`,
        timestamp: new Date(at).toISOString(),
        cwd: '/w/site',
        ...fields,
      })}\n`;
    const human = (at: number, content: string) =>
      row(at, {
        type: 'user',
        origin: { kind: 'human' },
        message: { content },
      });
    const edit = (at: number, dir: string) => {
      const input = { file_path: `/w/${dir}/a.ts` };
      const content = [{ type: 'tool_use', name: 'Edit', input }];
      return row(at, { type: 'assistant', message: { content } });
    };
    // Второй ход — чужой: от него остаётся только момент реплики.
    const text = [
      human(minute(1), 'сделай форму'),
      edit(minute(11), 'site'),
      human(minute(60), 'спасибо'),
      edit(minute(61), 'alien'),
    ].join('');
    const part = {
      ...{ agent: 'claude-code', session: 's-1', file: 's-1.jsonl' },
      ...{ from: 0, text },
      projects: [{ dir: '/w/site', project: 'Мастерская/Сайт' }],
    };
    const send = (sent: object) =>
      service.act(BORIS, 'acceptSessionPart', sent, 'artifacts');
    const { next } = (await send(part)) as { next: number };
    const now = minute(180);
    service.setNow(now);
    // Напоминание клиента: тишина закрывает незаконченный ход.
    await send({ ...part, from: next, text: '' });
    await service.recordWork();
    const [recorded] = expectOk(await live().works(projectId));
    const workId = recorded?.workId ?? '';

    const memory = consumer({
      companies: [
        {
          polisId,
          name: 'Мастерская',
          description: 'Чиним мебель',
          ownerApp: 'open-school',
          leader: { personId: ANNA, name: 'Анна' },
          members: [{ personId: BORIS, name: 'Борис', voice: false }],
          since: TEST_NOW,
        },
      ],
      projects: [
        project({
          projectId,
          polisId,
          name: 'Сайт',
          result: 'Заказы приходят с сайта',
          manager: BORIS,
          customer: 'Частная клиника',
          since: TEST_NOW,
          stages: [
            { name: 'Замысел', ...stage, state: 'accepted' },
            { name: 'Форма', ...stage, state: 'started' },
          ],
          work: [
            {
              workId,
              person: BORIS,
              at: minute(1),
              minutes: 10,
              ...TOLD,
              stage: 2,
            },
          ],
        }),
      ],
    });
    memory.setNow(now);
    // В примере нет того, когда и чем разобрано.
    const theirs = ['recordedAt', 'parsedAt', 'model'];
    const answers = async (app: typeof memory) => {
      const all = [
        expectOk(await app.project(projectId)),
        expectOk(await app.projects(polisId)),
        expectOk(await app.history(projectId)),
        expectOk(await app.projectWork(projectId)),
        expectOk(await app.works(projectId)),
        expectOk(await app.work(workId)),
      ];
      return JSON.parse(
        JSON.stringify(all, (key, value) =>
          theirs.includes(key) ? undefined : value,
        ),
      );
    };

    const served = await answers(live());
    expect(served[3]).toMatchObject({
      topics: [{ works: [{ workId, stage: { stage: 2 } }] }],
      time: { human: 15 * 60_000 },
    });
    expect(await answers(memory)).toStrictEqual(served);
  });

  it('компании нет — POLIS_NOT_FOUND, в журнале — имя приложения; связи нет — «недоступен»', async () => {
    const app = live();
    expectErr(await app.polis({ polisId: STRANGER }), 'POLIS_NOT_FOUND');
    expect(service.operations.at(-1)?.trace.channel?.name).toBe('shop');

    await service.down();

    expectErr(await app.polis({ polisId }), 'SERVICE_UNAVAILABLE');
  });

  // Сроки сравниваются, а не ждутся: `AbortSignal.timeout` — свой.
  describe('сроки', () => {
    let waits: number[];
    /** Срок вышел: часы приложения ушли на него, а ждать не пришлось. */
    let expired: ((ms: number) => void) | undefined;
    let timeout: ReturnType<typeof spyOn<typeof AbortSignal, 'timeout'>>;
    beforeEach(() => {
      waits = [];
      expired = undefined;
      timeout = spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
        waits.push(ms);
        if (expired === undefined) return new AbortController().signal;
        expired(ms);
        return AbortSignal.abort(new DOMException('срок', 'TimeoutError'));
      });
    });
    afterEach(() => timeout.mockRestore());

    // Сервис людей завис — polis отдаёт компанию без имён, но не раньше их
    // срока: приложению, которое ждёт столько же, досталось бы «недоступен».
    it('приложение ждёт polis дольше, чем polis — людей', async () => {
      const people = { url: 'http://127.0.0.1:1', app: 'polis' };
      const nameless = new LiveService(dir().path, people);
      try {
        const app = consumer({ url: nameless.url, app: 'shop' });
        const { leader } = expectOk(await app.polis({ polisId }));
        expect(leader).toEqual({ personId: ANNA });
      } finally {
        await nameless.down();
      }

      const [forPolis = 0, forPeople = 0] = waits;
      expect(waits).toHaveLength(2);
      expect(forPolis - forPeople).toBeGreaterThanOrEqual(1000);
    });

    it('чтение дождалось срока — следующие к сервису не идут, через 10 с идут', async () => {
      const app = live();
      let now = TEST_NOW;
      expired = (ms) => {
        now += ms;
        app.setNow(now);
      };
      expectErr(await app.polis({ polisId }), 'SERVICE_UNAVAILABLE');
      expired = undefined;

      const { payload } = expectErr(await app.list(), 'SERVICE_UNAVAILABLE');
      expect(payload).toEqual({ service: 'polis' });
      const named = { name: 'Мастерская' };
      expectErr(await app.polis(named), 'SERVICE_UNAVAILABLE');
      expect(waits).toHaveLength(1);

      app.setNow(now + 10_000);
      expectOk(await app.polis({ polisId }));
      expectOk(await app.list());
    });
  });
});

describe('приложение на прежнем теге', () => {
  /** `revokeVoice`, каким его знает `v0.7.0`: нового отказа в нём нет. */
  const { name, label, description, type, policy, input, output } =
    RevokeVoiceUcDef;
  const OldRevokeVoiceUcDef = UseCaseDef.define({
    ...{ name, label, description, type, policy, input, output },
    aggregate: PolisModuleDef.aggregates[0],
    callers: ['user', 'system'],
    errors: [
      PolisErrors.NOT_FOUND,
      PolisErrors.LEADER_PROTECTED,
      PolisErrors.NOT_MEMBER,
      PolisErrors.VOICE_ABSENT,
    ],
  });
  const OldPolisModuleDef = ModuleDef.define({
    ...{ name: 'polis', label: 'Полис', description: 'Как в v0.7.0' },
    external: true,
    ...{ dependsOn: [], aggregates: [], reactions: [], jobs: [] },
    useCases: [OldRevokeVoiceUcDef],
  });

  it('незнакомый отказ — SERVER_INTERNAL, код — в журнале приложения; у сервиса ничего не изменилось', async () => {
    const about = { polisId, personId: VERA, basis: 'Пример' };
    await service.act(ANNA, 'acceptMember', { ...about, voice: true });
    await service.act(ANNA, 'addOrganizer', about);
    const { app, logs } = testAppContext();
    const { logger } = app;
    const spec = { url: service.url, app: 'shop', logger };
    const client = new ModuleApi(
      OldPolisModuleDef,
      new HttpCommandTransport(spec),
      logger,
    );
    const before = expectOk(await live().history(polisId));

    const res = await client.dispatch(
      OldRevokeVoiceUcDef.command(about),
      new UserCaller({ uuid: ANNA }),
      testTrace(),
    );

    expectErr(res, 'SERVER_INTERNAL');
    expect(JSON.stringify(logs)).toContain('POLIS_ORGANIZER_NEEDS_VOICE');
    expect(expectOk(await live().history(polisId))).toEqual(before);
    const now = await live().ask('polis', 'revokeVoice', about, ANNA);
    expectErr(
      now as Result<unknown, DomainError>,
      'POLIS_ORGANIZER_NEEDS_VOICE',
    );
  });

  it('v0.8.0 вида ownerAppSet не знает: после смены хозяина вся история — SERVER_INTERNAL', async () => {
    const { name, label, description, type, policy, input } = GetHistoryUcDef;
    const Registered = v.object({ kind: v.literal('registered') });
    const OldGetHistoryUcDef = UseCaseDef.define({
      ...{ name, label, description, type, policy, input },
      aggregate: HistoryModuleDef.aggregates[0],
      callers: ['guest', 'user', 'system'],
      output: v.object({
        object: v.literal('polis'),
        records: v.array(
          v.variant('kind', [
            Registered,
            v.object({ kind: v.literal('described') }),
          ]),
        ),
      }),
      errors: [],
    });
    const OldHistoryModuleDef = ModuleDef.define({
      ...{ name: 'history', label: 'История', description: 'Как в v0.8.0' },
      external: true,
      ...{ dependsOn: [], aggregates: [], reactions: [], jobs: [] },
      useCases: [OldGetHistoryUcDef],
    });
    const { app } = testAppContext();
    const { logger } = app;
    const spec = { url: service.url, app: 'shop', logger };
    const transport = new HttpCommandTransport(spec);
    // Подключение прежнего тега целиком: ответ сверяет `remoteModule`.
    const api = new ApiApp(app, [
      {
        def: OldHistoryModuleDef,
        create: (deps) =>
          remoteModule(
            OldHistoryModuleDef,
            new ModuleApi(OldHistoryModuleDef, transport, logger),
            deps,
          ),
      },
    ]);
    const ask = () =>
      api.dispatch(
        OldHistoryModuleDef,
        OldGetHistoryUcDef.command({ objectId: polisId }),
        new GuestCaller(),
        testTrace(),
      );
    expect(expectOk(await ask()).records).toEqual([
      { kind: 'registered' },
      { kind: 'described' },
    ]);

    const choice = { polisId, ownerApp: 'u7-dev', basis: 'Пример' };
    await service.act(ANNA, 'setOwnerApp', choice);

    expectErr(await ask(), 'SERVER_INTERNAL');
    const { records } = expectOk(await live().history(polisId));
    expect(records.at(-1)).toMatchObject({
      ...{ kind: 'ownerAppSet', ownerApp: 'u7-dev' },
      was: { ownerApp: 'open-school' },
    });
  });
});
