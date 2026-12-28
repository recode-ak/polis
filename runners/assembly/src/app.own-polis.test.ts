import { beforeEach, describe, expect, it } from 'bun:test';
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

// Проект со своим полисом — приложение целиком, данные на диске. Каждый шаг —
// новое приложение, как новый процесс.

const dir = useTempDir('app-own-polis-');
const T0 = Date.UTC(2026, 11, 27);
const T1 = Date.UTC(2026, 11, 28);
/** Нурболат ведёт компанию, Вера — проект, Марат — второй его организатор. */
const [LEADER, VERA, MARAT] = [
  testUuid('nurbolat'),
  testUuid('vera'),
  testUuid('marat'),
];
const NAMES = { [LEADER]: 'Нурболат', [VERA]: 'Вера', [MARAT]: 'Марат' };
const vera = { personId: VERA, name: 'Вера' };
const marat = { personId: MARAT, name: 'Марат' };
const leader = { personId: LEADER, name: 'Нурболат' };
const people = Object.entries(NAMES).map(([uuid, name], at) =>
  person({ uuid, name, telegramId: 1001 + at }),
);

const send = (path: string, input: object, by = LEADER, at = T1) => {
  const [module = '', uc = ''] = path.split('.');
  return new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => at },
  ).dispatchByName(
    module,
    { uc, input },
    new UserCaller({ uuid: by }),
    testTrace(),
  );
};
const act = async <T = object>(path: string, input: object, by = LEADER) =>
  expectOk(await send(path, input, by)) as T;

const basis = 'так решили';
const reason = 'так нужно';
const plan = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };

let company: string;
beforeEach(async () => {
  const input = { name: 'u7-dev', leaderId: LEADER, basis };
  const made = await send('polis.registerPolis', input, LEADER, T0);
  company = (expectOk(made) as { polisId: string }).polisId;
});

const TEAM = { kind: 'project', name: 'Заказ', basis, leaderId: VERA };
const found = async (input: object = {}) =>
  (
    await act<{ polisId: string }>('polis.foundPolis', {
      ...{ parentId: company, ...TEAM, organizerIds: [MARAT] },
      ...input,
    })
  ).polisId;
const PROJECT = { name: 'Заказ', result: 'Приложение работает' };
const create = async (input: object) =>
  (
    await act<{ projectId: string }>('projects.createProject', {
      ...{ polisId: company, ...PROJECT },
      ...input,
    })
  ).projectId;

const get = (projectId: string) => act('projects.getProject', { projectId });
const list = () => act<object[]>('projects.listProjects', { polisId: company });
const history = async (objectId: string) =>
  (await act<{ records: object[] }>('history.getHistory', { objectId }))
    .records;

describe('App: проект со своим полисом', () => {
  it('руководителя сменили в полисе — и проект, и список называют нового; запись о заведении — прежнего', async () => {
    const goal = await create({ name: 'Сайт', managerId: LEADER });
    const team = await found();
    const projectId = await create({ ownPolisId: team });
    const head = { projectId, ownPolisId: team, managerLeft: false };
    const other = { projectId: goal, manager: leader, managerLeft: false };
    expect(await get(projectId)).toMatchObject({
      ...{ ...head, manager: vera },
      polis: { polisId: company, name: 'u7-dev' },
    });
    expect(await list()).toMatchObject([other, { ...head, manager: vera }]);

    const next = { polisId: team, personId: MARAT, basis };
    await act('polis.changeLeader', next, VERA);

    expect(await get(projectId)).toMatchObject({ ...head, manager: marat });
    expect(await list()).toMatchObject([other, { ...head, manager: marat }]);
    expect((await list())[0]).toMatchObject({ ownPolisId: undefined });
    expect(await history(projectId)).toMatchObject([
      { kind: 'created', by: leader, manager: vera },
    ]);
  });

  it('две команды в компании — у каждого проекта руководитель своего полиса', async () => {
    const first = await create({ ownPolisId: await found() });
    const other = await found({ name: 'Касса', leaderId: MARAT });
    const second = await create({ name: 'Касса', ownPolisId: other });

    expect(await list()).toMatchObject([{ manager: vera }, { manager: marat }]);
    expect(await get(first)).toMatchObject({ manager: vera });
    expect(await get(second)).toMatchObject({ manager: marat });
    expect(await history(second)).toMatchObject([{ manager: marat }]);
  });

  it('организатор компании проект не меняет, пока не станет организатором его полиса', async () => {
    const team = await found();
    const projectId = await create({ ownPolisId: team });
    const steps = [
      ['changeProject', { projectId, name: 'Витрина' }],
      ['changeProject', { projectId, due: '2027-06-01' }],
      ['addStage', { projectId, ...plan }],
      ['stopProject', { projectId, reason }],
    ] as const;

    for (const [uc, input] of steps) {
      const res = await send(`projects.${uc}`, input);
      const { denyMessage } = expectErr(res, 'ACCESS_DENIED').payload as {
        denyMessage: string;
      };
      expect([uc, denyMessage]).toEqual([
        uc,
        expect.stringContaining('стань организатором полиса проекта'),
      ]);
    }
    expect(await history(projectId)).toHaveLength(1);

    const member = { polisId: team, personId: LEADER, basis };
    await act('polis.acceptMember', { ...member, voice: true }, VERA);
    await act('polis.addOrganizer', member, VERA);
    for (const [uc, input] of steps) await act(`projects.${uc}`, input);
    expect(await get(projectId)).toMatchObject({ state: 'stopped' });
  });

  it('повтор заведения с тем же id — «уже так», хоть и имя занято; второй записи нет', async () => {
    const [polisId, projectId] = [testUuid('team'), testUuid('deal')];
    expect(await found({ polisId })).toBe(polisId);
    const deal = { projectId, ownPolisId: polisId };
    expect(await create(deal)).toBe(projectId);

    const twice = { parentId: company, ...TEAM, polisId };
    const again = await send('polis.foundPolis', twice);
    expect(expectErr(again, 'POLIS_ID_TAKEN').payload).toEqual({ polisId });
    const input = { polisId: company, ...PROJECT, ...deal };
    const repeated = await send('projects.createProject', input);
    const { payload } = expectErr(repeated, 'PROJECT_ID_TAKEN');
    expect(payload).toEqual({ projectId });

    expect(await list()).toHaveLength(1);
    expect(await history(polisId)).toMatchObject([
      { kind: 'registered' },
      { kind: 'accepted' },
      { kind: 'organizerAdded' },
    ]);
    expect(await history(projectId)).toHaveLength(1);
  });

  it('id полиса проекту не взять, id проекта — полису; истории обоих целы', async () => {
    const goal = await create({ name: 'Сайт', managerId: LEADER });
    const deal = { polisId: company, ...PROJECT, managerId: LEADER };
    const asPolis = { ...deal, projectId: company };
    const res = await send('projects.createProject', asPolis);
    expectErr(res, 'PROJECT_ID_TAKEN');
    const asGoal = { parentId: company, ...TEAM, polisId: goal };
    expectErr(await send('polis.foundPolis', asGoal), 'POLIS_ID_TAKEN');

    expect(await history(company)).toMatchObject([{ kind: 'registered' }]);
    expect(await history(goal)).toMatchObject([{ kind: 'created' }]);
  });

  it('руководителя проекта меняют в его полисе, самого не передают', async () => {
    const ownPolisId = await found();
    const projectId = await create({ ownPolisId });
    const other = await found({ name: 'Другой', leaderId: LEADER });
    const manager = { projectId, managerId: MARAT, reason };
    const move = { projectId, polisId: other, reason };
    for (const res of [
      await send('projects.assignManager', manager, VERA),
      await send('projects.transferProject', move),
    ]) {
      const { payload } = expectErr(res, 'PROJECT_HAS_OWN_POLIS');
      expect(payload).toEqual({ ownPolisId });
    }
    expect(await history(projectId)).toHaveLength(1);
  });
});

describe('App: цель становится проектом', () => {
  /** Цель Нурболата: стадия принята, вторая начата, принимает он же. */
  const grown = async () => {
    const goal = { name: 'Сайт', managerId: LEADER, due: '2027-06-01' };
    const projectId = await create(goal);
    const stage = { projectId, stage: 1 };
    const sent = { ...stage, ready: 'Текст', where: 'docs' };
    const yes = { ...stage, words: 'Да', basis: 'own' };
    for (const [uc, input] of [
      ['assignAcceptor', { projectId, acceptorId: LEADER, reason }],
      ['addStage', { projectId, ...plan }],
      ['addStage', { projectId, ...plan, name: 'Показ', due: '2027-05-01' }],
      ['startStage', stage],
      ['submitStage', sent],
      ['acceptStage', yes],
      ['startStage', { projectId, stage: 2 }],
    ] as const) {
      await act(`projects.${uc}`, input);
    }
    return projectId;
  };
  const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

  it('id, стадии, сроки и история те же; ведёт руководитель полиса; принимающего, которого там нет, сняли — видно', async () => {
    const projectId = await grown();
    const [before, past] = [
      plain(await get(projectId)),
      await history(projectId),
    ];
    const team = await found();
    const given = { projectId, ownPolisId: team, reason };

    await act('projects.giveOwnPolis', given);

    const { acceptor, acceptorLeft, ...same } = before;
    expect([acceptor, acceptorLeft]).toEqual([leader, false]);
    const after = plain(await get(projectId));
    expect(after).toEqual({ ...same, manager: vera, ownPolisId: team });
    const records = await history(projectId);
    expect(records.slice(0, -1)).toEqual(past);
    expect(plain(records.at(-1))).toEqual({
      ...{ kind: 'ownPolisGiven', no: past.length + 1, at: T1, by: leader },
      ...{ ownPolis: { polisId: team, name: 'Заказ' }, manager: vera },
      ...{ acceptor: null, reason: { text: reason, at: T1 } },
      was: { manager: leader, acceptor: leader },
    });
    expect(await list()).toMatchObject([{ projectId, manager: vera }]);

    const again = await send('projects.giveOwnPolis', given);
    expectErr(again, 'PROJECT_HAS_OWN_POLIS');
    expect(await history(projectId)).toHaveLength(past.length + 1);
  });

  it('управляет дальше команда; организатор компании вошёл — снова может и он', async () => {
    const projectId = await grown();
    const team = await found();
    await act('projects.giveOwnPolis', { projectId, ownPolisId: team, reason });
    const second = { projectId, stage: 2 };
    const sent = { ...second, ready: 'Экран', where: 'docs' };
    expectErr(await send('projects.submitStage', sent), 'ACCESS_DENIED');
    await act('projects.submitStage', sent, MARAT);

    await act('polis.enterPolis', { polisId: team, basis: 'помогаю' });
    const yes = { ...second, words: 'Да', basis: 'own' };
    await act('projects.acceptStage', yes);
    await act('projects.completeProject', { projectId });

    expect(await get(projectId)).toMatchObject({ state: 'completed' });
    expect(await act('polis.getPolis', { polisId: team })).toMatchObject({
      closed: { basis: 'Проект «Сайт» выполнен' },
    });
  });
});

/** Ответы, какими их ждёт приложение на теге `v0.9.0`: короткая копия схем. */
const Person = v.object({ personId: v.string(), name: v.optional(v.string()) });
const Said = v.object({ text: v.string(), at: v.number() });
const OldSummary = {
  projectId: v.string(),
  name: v.string(),
  customer: v.optional(v.string()),
  manager: Person,
  managerLeft: v.boolean(),
  state: v.picklist(['open', 'completed', 'stopped']),
  closed: v.optional(
    v.object({ by: Person, at: v.number(), reason: v.optional(Said) }),
  ),
  due: v.optional(v.string()),
  firstDue: v.optional(v.string()),
  dueMoves: v.number(),
  progress: v.object({ accepted: v.number(), total: v.number() }),
  lastMoveAt: v.optional(v.number()),
  lastAcceptedAt: v.optional(v.number()),
};
const OldProject = v.object({
  ...OldSummary,
  polis: v.object({ polisId: v.string(), name: v.string() }),
  result: v.string(),
  resultChangedAt: v.optional(v.number()),
  since: v.number(),
  stages: v.array(v.object({ stage: v.number(), state: v.string() })),
  dropped: v.array(v.object({ stage: v.number() })),
});
const OldList = v.array(v.object(OldSummary));
const OldInside = v.object({
  inside: v.array(
    v.object({
      ...{ polisId: v.string(), name: v.string(), kind: v.string() },
      ...{ parentId: v.string(), ownerApp: v.optional(v.string()) },
      members: v.optional(v.array(v.object({ person: Person }))),
    }),
  ),
});
const OldCreated = v.strictObject({
  ...{ kind: v.literal('created'), no: v.number(), at: v.number(), by: Person },
  ...{ name: v.string(), result: v.string(), manager: Person },
});

describe('App: приложение на прежнем теге', () => {
  it('v0.9.0 читает и цель, и проект, список, полис и запись о заведении', async () => {
    const goal = await create({ name: 'Сайт', managerId: LEADER });
    const team = await found();
    const projectId = await create({ ownPolisId: team });

    expect(v.parse(OldProject, await get(goal)).manager).toEqual(leader);
    expect(v.parse(OldProject, await get(projectId)).manager).toEqual(vera);
    const managers = v.parse(OldList, await list()).map((one) => one.manager);
    expect(managers).toEqual([leader, vera]);
    const polis = await act('polis.getPolis', { polisId: company });
    expect(v.parse(OldInside, polis).inside).toMatchObject([
      { kind: 'project' },
    ]);
    for (const [id, manager] of [
      [goal, leader],
      [projectId, vera],
    ] as const) {
      const [created] = await history(id);
      expect(v.parse(OldCreated, created).manager).toEqual(manager);
    }
  });

  it('проект, записанный прежним кодом, читается как цель, и ведут его по-прежнему', async () => {
    const projectId = testUuid('old');
    // Строка — из `projects.project.json` кода `v0.9.0`, id свои.
    const old = {
      ...{ uuid: projectId, createdAt: T0, updatedAt: T0, version: 1 },
      ...{ polisId: company, name: 'polis', result: 'Работает' },
      ...{ managerId: LEADER, formerNames: [], dueMoves: 0, state: 'open' },
      ...{ stages: [], dropped: [], stageDueMoves: 0, addedAfterStart: 0 },
      lastRecord: 1,
    };
    const file = dir().file('projects.project.json');
    await Bun.write(file, JSON.stringify([old]));

    const before = await get(projectId);
    expect(before).toMatchObject({ manager: leader, managerLeft: false });
    expect(before).toMatchObject({ ownPolisId: undefined });
    expect(v.parse(OldProject, before)).toMatchObject({ name: 'polis' });
    expect(await Bun.file(file).json()).toEqual([old]);

    await act('projects.addStage', { projectId, ...plan });
    const [row] = await Bun.file(file).json();
    expect(row).toMatchObject({ managerId: LEADER });
    expect(row).not.toHaveProperty('ownPolisId');
  });
});
