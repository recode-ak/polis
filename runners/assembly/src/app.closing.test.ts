import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { PolisJsonRepo } from '@polis/be-polis';
import { ProjectJsonRepo } from '@polis/be-projects';
import { UserCaller } from 'dmg-core';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import * as v from 'valibot';
import { App } from './app';

// Проект закрыт — закрыт его полис, люди в родителе: приложение целиком, данные
// на диске. Каждый шаг — новое приложение, как новый процесс.

const dir = useTempDir('app-closing-');
const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2027, 0, 11);
/**
 * Нурболат ведёт компанию; Вера — команду, в компании её нет; Инна — голос в
 * команде; Гульнара — заказчица, участница команды; Ермек — ученик.
 */
const [LEADER, VERA, INNA, GULNARA, ERMEK] = [
  testUuid('nurbolat'),
  testUuid('vera'),
  testUuid('inna'),
  testUuid('gulnara'),
  testUuid('ermek'),
];
const NAMES = {
  ...{ [LEADER]: 'Нурболат', [VERA]: 'Вера', [INNA]: 'Инна' },
  ...{ [GULNARA]: 'Гульнара', [ERMEK]: 'Ермек' },
};
const people = Object.entries(NAMES).map(([uuid, name], at) =>
  person({ uuid, name, telegramId: 1001 + at }),
);
const shown = (personId: string) => ({ personId, name: NAMES[personId] });

let now = T0;
const send = (path: string, input: object, by = LEADER) => {
  const [module = '', uc = ''] = path.split('.');
  return new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => now },
  ).dispatchByName(
    module,
    { uc, input },
    new UserCaller({ uuid: by }),
    testTrace(),
  );
};
const act = async <T = object>(path: string, input: object, by = LEADER) =>
  expectOk(await send(path, input, by)) as T;
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

const why = 'так решили';
const reason = 'Передумали';
const words = 'Показали врачам, запись работает';

const found = async (parentId: string, name: string, leaderId = VERA) => {
  const input = { parentId, kind: 'project', name, leaderId, basis: why };
  const by = parentId === company ? LEADER : VERA;
  return (await act<{ polisId: string }>('polis.foundPolis', input, by))
    .polisId;
};
const create = async (polisId: string, name: string, own: object) => {
  const input = { polisId, name, result: 'Работает', ...own };
  const by = polisId === company ? LEADER : VERA;
  return (await act<{ projectId: string }>('projects.createProject', input, by))
    .projectId;
};
const accept = (polisId: string, personId: string, voice: boolean, by = VERA) =>
  act('polis.acceptMember', { polisId, personId, voice, basis: why }, by);

type Member = { person: { personId: string }; voice: boolean };
type Polis = { members: Member[]; closed?: object; enrollmentOpen?: true };
const polis = async (polisId: string): Promise<Polis> =>
  plain(await act('polis.getPolis', { polisId }));
/** Кто в полисе и с голосом ли: по имени, в порядке вступления. */
const roles = async (polisId: string) =>
  (await polis(polisId)).members.map(({ person, voice }) => [
    NAMES[person.personId],
    voice,
  ]);
type Record = { kind: string; [field: string]: unknown };
const history = async (objectId: string): Promise<Record[]> =>
  plain(await act<{ records: object }>('history.getHistory', { objectId }))
    .records;
const movesIn = async (objectId: string) =>
  (await history(objectId)).filter(({ kind }) => kind === 'moved');
const stateOf = async (projectId: string) =>
  (await act<{ state: string }>('projects.getProject', { projectId })).state;

let company: string;
let team: string;
let deal: string;
beforeEach(async () => {
  now = T0;
  const made = { name: 'u7-dev', leaderId: LEADER, basis: why };
  ({ polisId: company } = await act('polis.registerPolis', made));
  team = await found(company, 'Клиника');
  deal = await create(company, 'Приложение', { ownPolisId: team });
  await accept(team, INNA, true);
  await accept(team, LEADER, false);
  for (const personId of [GULNARA, ERMEK]) {
    await act('polis.addParticipant', { polisId: team, personId }, VERA);
  }
  await act('polis.openEnrollment', { polisId: team }, VERA);
  now = T0 + DAY;
});

const WAYS = [
  ['completeProject', { words }, 'Проект «Приложение» выполнен'],
  ['stopProject', { reason }, 'Проект «Приложение» остановлен'],
  ['cancelProject', { reason }, 'Проект «Приложение» отменён'],
] as const;

describe('App: проект закрыт — закрыт его полис', () => {
  it.each(WAYS)('%s', async (uc, input, basis) => {
    const answer = await act(
      `projects.${uc}`,
      { projectId: deal, ...input },
      VERA,
    );

    const voiced = [VERA, INNA].map((personId) => ({ personId, voice: true }));
    expect(answer).toEqual({ moved: voiced });
    const closed = { at: now, basis };
    const own = await polis(team);
    expect(own.closed).toEqual(closed);
    expect(own).not.toHaveProperty('enrollmentOpen');
    expect(await roles(company)).toEqual([
      ['Нурболат', true],
      ['Вера', true],
      ['Инна', true],
    ]);
    const said = { at: now, by: shown(VERA), basis: { text: basis, at: now } };
    expect((await history(team)).at(-1)).toEqual({
      ...{ kind: 'closed', no: 7, ...said },
    });
    const from = { polisId: team, name: 'Клиника' };
    expect(await movesIn(company)).toEqual(
      [VERA, INNA].map((personId, i) => ({
        ...{ kind: 'moved', no: i + 2, ...said },
        ...{ person: shown(personId), voice: true, from },
      })),
    );
  });

  it('закрывает принимающая — участница: сама в компанию не перешла, ученик тоже', async () => {
    const named = { projectId: deal, acceptorId: GULNARA, reason: why };
    await act('projects.assignAcceptor', named, VERA);

    await act('projects.completeProject', { projectId: deal, words }, GULNARA);

    expect(await stateOf(deal)).toBe('completed');
    expect((await polis(company)).members).toHaveLength(3);
    expect(await movesIn(company)).toMatchObject([
      { by: shown(GULNARA), person: shown(VERA) },
      { by: shown(GULNARA), person: shown(INNA) },
    ]);
    const asked = { polisId: team };
    const seen = plain(await act('polis.getParticipants', asked));
    expect(seen.participants).toHaveLength(2);
  });

  it('повтор — «уже закрыт»: второй записи нет ни у кого', async () => {
    const input = { projectId: deal, reason };
    await act('projects.stopProject', input, VERA);
    const before = await Bun.file(dir().file('events.json')).text();
    const again = await send('projects.stopProject', input, VERA);
    expectErr(again, 'PROJECT_CLOSED');
    expect(await Bun.file(dir().file('events.json')).text()).toBe(before);
  });

  it('исключённая компанией вернулась; её участие в компании закончено переходом', async () => {
    await accept(company, INNA, true, LEADER);
    const inna = { polisId: company, personId: INNA, basis: why };
    await act('polis.excludeMember', inna);
    await act('polis.addParticipant', { polisId: company, personId: INNA });

    await act('projects.stopProject', { projectId: deal, reason }, VERA);

    expect(await roles(company)).toContainEqual(['Инна', true]);
    const { participants } = plain(
      await act('polis.getParticipants', { polisId: company }),
    );
    expect(participants).toMatchObject([
      { person: shown(INNA), periods: [{ gone: { how: 'accepted' } }] },
    ]);
  });

  it('закрыли цель — полис, где она стоит, прежний', async () => {
    const goal = await create(team, 'Показ', { managerId: VERA });
    const before = await Bun.file(dir().file('polis.polis.json')).text();

    const answer = await act(
      'projects.stopProject',
      { projectId: goal, reason },
      VERA,
    );

    expect(answer).toEqual({});
    expect(await Bun.file(dir().file('polis.polis.json')).text()).toBe(before);
  });

  it('стадия не принята или закрывает посторонний — полисы прежние', async () => {
    const stage = { name: 'Показ', result: 'Экран', check: 'Открыть' };
    await act('projects.addStage', { projectId: deal, ...stage }, VERA);
    const files = ['polis.polis.json', 'projects.project.json', 'events.json'];
    const read = () =>
      Promise.all(files.map((name) => Bun.file(dir().file(name)).text()));
    const before = await read();

    const done = { projectId: deal, words };
    const early = await send('projects.completeProject', done, VERA);
    expectErr(early, 'PROJECT_STAGES_NOT_ACCEPTED');
    const alien = await send('projects.completeProject', done, LEADER);
    expectErr(alien, 'ACCESS_DENIED');

    expect(await read()).toEqual(before);
  });
});

describe('App: внутри проекта открыто', () => {
  it('перечень целиком; закрыли всё, у полиса без дела — завели и отменили; люди дошли до компании', async () => {
    const goal = await create(team, 'Показ', { managerId: VERA });
    const shop = await found(team, 'Касса', ERMEK).catch(() => '');
    const inner = await create(team, 'Касса', { ownPolisId: shop });
    const bare = await found(team, 'Без дела');
    const stop = (projectId: string, by = VERA) =>
      send('projects.stopProject', { projectId, reason }, by);

    const { payload } = expectErr(await stop(deal), 'PROJECT_INSIDE_OPEN');
    expect(payload).toEqual({
      projects: [
        { projectId: goal, name: 'Показ' },
        { projectId: inner, name: 'Касса' },
      ],
      polises: [{ polisId: bare, name: 'Без дела' }],
      tasks: [],
    });

    expectOk(await stop(goal));
    expectOk(await stop(inner, ERMEK));
    const rest = await create(team, 'Лишний', { ownPolisId: bare });
    await act('projects.cancelProject', { projectId: rest, reason }, VERA);
    expectOk(await stop(deal));

    // Ермек вёл внутреннюю команду: перешёл в среднюю, а из неё — в компанию.
    expect(await roles(team)).toContainEqual(['Ермек', true]);
    expect(await roles(company)).toContainEqual(['Ермек', true]);
  });
});

describe('App: организатор родителя вошёл', () => {
  const enter = (polisId: string, by: string) =>
    send('polis.enterPolis', { polisId, basis: 'ментор пропал' }, by);

  it('ведущая пропала: сменил руководителя и закрыл проект; вход виден и после выхода', async () => {
    const stop = () =>
      send('projects.stopProject', { projectId: deal, reason });
    expectErr(await stop(), 'ACCESS_DENIED');
    expectOk(await enter(team, LEADER));
    const inna = { polisId: team, personId: INNA, basis: why };
    await act('polis.addOrganizer', inna);
    await act('polis.changeLeader', inna);
    expect(await act('projects.getProject', { projectId: deal })).toMatchObject(
      {
        manager: shown(INNA),
      },
    );

    expectOk(await stop());

    await act('polis.leavePolis', { polisId: team });
    const entries = (await history(team)).filter(
      ({ kind }) => kind === 'entered',
    );
    expect(entries).toEqual([
      {
        ...{ kind: 'entered', no: 7, at: now, by: shown(LEADER) },
        ...{ person: shown(LEADER), basis: { text: 'ментор пропал', at: now } },
        from: { polisId: company, name: 'u7-dev' },
      },
    ]);
  });

  it('внутри открыто чужое: вошёл из закрываемого полиса, отменил дело — внешний закрылся', async () => {
    const shop = await found(team, 'Касса', ERMEK);
    const inner = await create(team, 'Касса', { ownPolisId: shop });
    const stop = () =>
      send('projects.stopProject', { projectId: deal, reason }, VERA);
    const cancel = () =>
      send('projects.cancelProject', { projectId: inner, reason }, VERA);
    expectErr(await stop(), 'PROJECT_INSIDE_OPEN');
    expectErr(await cancel(), 'ACCESS_DENIED');

    // Участница внешнего войти не может: ей — к его организатору.
    expectErr(await enter(shop, GULNARA), 'ACCESS_DENIED');
    expectOk(await enter(shop, VERA));
    expectOk(await cancel());
    expectOk(await stop());

    expect((await polis(shop)).closed).toBeDefined();
    expect((await polis(team)).closed).toBeDefined();
  });

  it('полису без дела завели проект; чтобы его отменить — вошли', async () => {
    const bare = await found(team, 'Без дела', ERMEK);
    const rest = await create(team, 'Лишний', { ownPolisId: bare });
    const cancel = () =>
      send('projects.cancelProject', { projectId: rest, reason }, VERA);
    expectErr(await cancel(), 'ACCESS_DENIED');
    expectOk(await enter(bare, VERA));
    expectOk(await cancel());
  });
});

describe('App: закрытый полис', () => {
  beforeEach(async () => {
    const outcome = { polisId: team, personId: ERMEK, outcome: 'Учится' };
    await act('polis.setOutcome', outcome, VERA);
    await act('projects.stopProject', { projectId: deal, reason }, VERA);
  });

  it('итог сменили — виден и новый, и прежний', async () => {
    const outcome = { polisId: team, personId: ERMEK, outcome: 'Прошёл' };
    await act('polis.setOutcome', outcome, VERA);

    expect((await history(team)).at(-1)).toMatchObject({
      ...{ kind: 'outcomeSet', outcome: 'Прошёл', was: { outcome: 'Учится' } },
    });
  });

  it('организатор компании вошёл в закрытый и сменил итог; полис закрыт по-прежнему', async () => {
    const outcome = { polisId: team, personId: ERMEK, outcome: 'Прошёл' };
    expectErr(await send('polis.setOutcome', outcome), 'ACCESS_DENIED');
    const before = (await polis(team)).closed;
    await act('polis.enterPolis', { polisId: team, basis: 'итоги' });
    await act('polis.setOutcome', outcome);

    expect((await polis(team)).closed).toEqual(before);
    expect((await history(team)).slice(-2)).toMatchObject([
      { kind: 'entered', by: shown(LEADER) },
      { kind: 'outcomeSet', by: shown(LEADER), was: { outcome: 'Учится' } },
    ]);
  });

  it('ни дела, ни полиса внутри, ни передать туда; своим для нового дела он не станет', async () => {
    await act('polis.leavePolis', { polisId: team });
    const goal = await create(company, 'Сайт', { managerId: LEADER });
    const place = { kind: 'project', name: 'Ещё', leaderId: VERA, basis: why };
    const thing = { polisId: team, name: 'Ещё', result: 'Р', managerId: VERA };
    const inside = { parentId: team, ...place };
    expectErr(await send('polis.foundPolis', inside, VERA), 'POLIS_CLOSED');
    const made = await send('projects.createProject', thing, VERA);
    expectErr(made, 'POLIS_CLOSED');
    const moved = { projectId: goal, polisId: team, reason };
    const sent = await send('projects.transferProject', moved);
    expectErr(sent, 'ACCESS_DENIED');

    const again = { polisId: company, ownPolisId: team, name: 'Снова' };
    const own = { ...again, result: 'Р' };
    const res = await send('projects.createProject', own);
    expectErr(res, 'PROJECT_OWN_POLIS_BUSY');
  });
});

/** Записи полисов и дел по порядку; `failing` — чья падает. */
const watch = (failing?: string) => {
  const saved: string[] = [];
  const note = async (ids: readonly string[], write: () => Promise<void>) => {
    if (ids.some((uuid) => uuid === failing)) throw new Error('диск');
    await write();
    saved.push(...ids);
  };
  const { save } = PolisJsonRepo.prototype;
  const { saveAll } = ProjectJsonRepo.prototype;
  const spies = [
    spyOn(PolisJsonRepo.prototype, 'save').mockImplementation(function (
      this: PolisJsonRepo,
      polis,
    ) {
      return note([polis.uuid], () => save.call(this, polis));
    }),
    spyOn(ProjectJsonRepo.prototype, 'saveAll').mockImplementation(function (
      this: ProjectJsonRepo,
      all,
    ) {
      const ids = all.map(({ uuid }) => uuid);
      return note(ids, () => saveAll.call(this, all));
    }),
  ];
  return { saved, stop: () => spies.map((spy) => spy.mockRestore()) };
};

describe('App: порядок записи и сбой', () => {
  let watching: ReturnType<typeof watch> | undefined;
  afterEach(() => watching?.stop());
  const stop = () =>
    send('projects.stopProject', { projectId: deal, reason }, VERA);

  it('родитель, свой полис, дело', async () => {
    watching = watch();
    expectOk(await stop());
    expect(watching.saved).toEqual([company, team, deal]);
  });

  it.each([
    ['родитель', () => company, 0],
    ['свой полис', () => team, 1],
    ['дело', () => deal, 2],
  ] as const)(
    'не записался %s — дело открыто; повтор закрывает, переходов столько же',
    async (_, failing, written) => {
      watching = watch(failing());
      expectErr(await stop(), 'SERVER_INTERNAL');
      expect(watching.saved).toEqual([company, team].slice(0, written));
      watching.stop();
      expect(await stateOf(deal)).toBe('open');

      expectOk(await stop());

      expect(await stateOf(deal)).toBe('stopped');
      expect((await polis(team)).closed).toMatchObject({ at: now });
      expect(await movesIn(company)).toMatchObject([
        { person: shown(VERA) },
        { person: shown(INNA) },
      ]);
      const ends = (await history(team)).filter(
        ({ kind }) => kind === 'closed',
      );
      expect(ends).toHaveLength(1);
      expect(await history(deal)).toHaveLength(2);
    },
  );
});

/** Ответ о полисе, каким его ждёт приложение на теге `v0.9.0`: копия схемы. */
const Person = v.object({ personId: v.string(), name: v.optional(v.string()) });
const OldPolis = v.object({
  ...{ polisId: v.string(), name: v.string(), kind: v.string() },
  ...{ since: v.number(), leader: Person },
  members: v.array(v.object({ person: Person, voice: v.boolean() })),
  inside: v.array(v.object({ polisId: v.string(), name: v.string() })),
});

describe('App: закрытый полис и прежний тег', () => {
  it('v0.9.0 читает полис, список и ответ закрытия: новое поле — лишнее', async () => {
    const input = { projectId: deal, reason };
    const answer = await act('projects.stopProject', input, VERA);
    expect(v.parse(v.object({}), answer)).toEqual({});
    for (const polisId of [company, team]) {
      const seen = v.parse(OldPolis, await act('polis.getPolis', { polisId }));
      expect(seen).not.toHaveProperty('closed');
    }
  });

  it('полис, записанный прежним кодом, открыт; чтение строку не переписывает', async () => {
    // Строка — из `polis.polis.json` кода `v0.9.0`, id свои.
    const days = { since: T0, voiceSince: T0, organizerSince: T0 };
    const old = {
      ...{ uuid: testUuid('old'), createdAt: T0, updatedAt: T0, version: 1 },
      ...{ kind: 'project', parentId: company, name: 'Прежний' },
      ...{ formerNames: [], leaderId: VERA, lastRecord: 1 },
      members: [{ personId: VERA, ...days }],
    };
    const file = Bun.file(dir().file('polis.polis.json'));
    await Bun.write(file, JSON.stringify([...(await file.json()), old]));

    expect(await polis(old.uuid)).not.toHaveProperty('closed');
    const rows = await Bun.file(dir().file('polis.polis.json')).json();
    expect(rows.at(-1)).toEqual(old);
  });
});
