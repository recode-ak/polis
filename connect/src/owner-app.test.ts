import { afterEach, describe, expect, it } from 'bun:test';
import { type DomainError, type Result, Trace } from 'dmg-core';
import { expectErr, expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { consumer } from './consumer.fixture';
import { LiveService } from './live-service.fixture';

// Полис ведёт «open-school»: что слышат другие приложения и что она делает
// сама, без человека. По сети и в памяти — одно и то же.

const [ANNA, BORIS, VERA] = [testUuid(1), testUuid(2), testUuid(3)];
const OWNER = 'open-school' as const;
const basis = '30 дней без занятий';

const dir = useTempDir('open-polis-owner-');
let service: LiveService | undefined;
afterEach(async () => {
  await service?.down();
  service = undefined;
});

type App = ReturnType<typeof consumer>;
type Opened = {
  readonly polisId: string;
  /** То же приложение под названным именем. */
  readonly named: (app: string) => App;
};

const onService = async (): Promise<Opened> => {
  service = new LiveService(dir().path, {
    people: [
      person({ uuid: ANNA, name: 'Анна', telegramId: 1 }),
      person({ uuid: BORIS, name: 'Борис', telegramId: 2 }),
      person({ uuid: VERA, name: 'Вера', telegramId: 3 }),
    ],
  });
  const { url } = service;
  const made = await service.act(ANNA, 'registerPolis', {
    ...{ name: 'Школа', leaderId: ANNA, basis: 'Пример' },
    ownerApp: OWNER,
  });
  const { polisId } = made as { polisId: string };
  const boris = { personId: BORIS, voice: false, basis: 'Пример' };
  await service.act(ANNA, 'acceptMember', { polisId, ...boris });
  return { polisId, named: (app) => consumer({ url, app }) };
};

const companies = [
  {
    ...{ polisId: testUuid('polis'), name: 'Школа', ownerApp: OWNER },
    leader: { personId: ANNA, name: 'Анна' },
    members: [{ personId: BORIS, name: 'Борис', voice: false }],
  },
  // Веру знает сервис людей: в «Школе» её нет.
  {
    ...{ polisId: testUuid('bakery'), name: 'Пекарня' },
    leader: { personId: VERA, name: 'Вера' },
  },
];
const inMemory = async (): Promise<Opened> => ({
  polisId: testUuid('polis'),
  named: (app) => consumer({ companies, app }),
});

type Answer = Result<unknown, DomainError>;
const expectOther = (res: unknown) => {
  const refusal = expectErr(res as Answer, 'POLIS_OWNER_APP_OTHER');
  expect(refusal).toMatchObject({ payload: { ownerApp: OWNER } });
};

describe.each([
  ['живой сервис', onService],
  ['в памяти', inMemory],
] as const)('%s: полис ведёт другое приложение', (_, open) => {
  it('имя и новый проект — отказ называет хозяина; хозяину можно', async () => {
    const { polisId, named } = await open();
    const [shop, school] = [named('shop'), named(OWNER)];
    const rename = { polisId, name: 'Наша' };
    const site = { polisId, name: 'Сайт', result: 'Есть', managerId: ANNA };

    for (const how of ['ask', 'pass'] as const) {
      expectOther(await shop[how]('polis', 'renamePolis', rename, ANNA));
      expectOther(await shop[how]('projects', 'createProject', site, ANNA));
    }
    expect(expectOk(await shop.polis({ polisId })).name).toBe('Школа');

    expectOk(await school.pass('polis', 'renamePolis', rename, ANNA));
    expectOk(await school.ask('projects', 'createProject', site, ANNA));
  });

  it('само приложение зовётся командой — имя всё равно из источника', async () => {
    const { polisId, named } = await open();
    const trace = Trace.fromRequest({
      ...{ requestId: 'r-1', channel: { name: 'cli' } },
    });
    const rename = { polisId, name: 'Наша' };
    const res = await named('shop').ask(
      ...(['polis', 'renamePolis', rename, ANNA, trace] as const),
    );
    expectOther(res);
  });

  it('выйти можно из любого', async () => {
    const { polisId, named } = await open();
    const out = { polisId };
    expectOk(await named('shop').ask('polis', 'leavePolis', out, BORIS));
  });

  it('без человека: участники и итог — только хозяин, с причиной; автор — приложение', async () => {
    const { polisId, named } = await open();
    const [shop, school] = [named('shop'), named(OWNER)];
    const about = { polisId, personId: VERA };
    const add = { ...about, basis: 'оплатила' };
    const outcome = { ...about, outcome: 'Не закончила', basis };

    expectErr(
      (await shop.alone('polis', 'addParticipant', add)) as Answer,
      'ACCESS_DENIED',
    );
    expectErr(
      (await school.pass('polis', 'addParticipant', add)) as Answer,
      'ACCESS_DENIED',
    );
    expectErr(
      (await school.alone('polis', 'addParticipant', about)) as Answer,
      'POLIS_BASIS_REQUIRED',
    );
    expectOk(await school.alone('polis', 'addParticipant', add));
    const end = { ...about, basis };
    expectOk(await school.alone('polis', 'endParticipation', end));
    expectOk(await school.alone('polis', 'setOutcome', outcome));
    const renamed = { polisId, name: 'Наша' };
    expectErr(
      (await school.alone('polis', 'renamePolis', renamed)) as Answer,
      'ACCESS_DENIED',
    );

    const list = { polisId };
    const read = expectOk(await school.ask('polis', 'getParticipants', list));
    const [vera] = (read as { participants: { outcome: object }[] })
      .participants;
    expect(vera?.outcome).toMatchObject({ text: 'Не закончила', app: OWNER });
    expect(vera?.outcome).not.toHaveProperty('by');
    const { records } = expectOk(await school.history(polisId));
    expect(
      records.slice(-3).map(({ kind, by, app }) => [kind, by, app]),
    ).toEqual([
      ['participantAdded', undefined, OWNER],
      ['participationEnded', undefined, OWNER],
      ['outcomeSet', undefined, OWNER],
    ]);
  });

  it('без человека: цель и её уроки ведёт хозяин, а находит их по человеку', async () => {
    const { polisId, named } = await open();
    const [shop, school] = [named('shop'), named(OWNER)];
    const say = async (uc: string, input: object, app = school) =>
      (await app.alone('projects', uc, input)) as Answer;
    const [site, shelf] = [testUuid('site'), testUuid('shelf')];
    const about = { polisId, result: 'Работает', managerId: BORIS };
    const goal = { ...about, projectId: site, name: 'Сайт — Вера' };

    expectErr(await say('createProject', goal, shop), 'ACCESS_DENIED');
    expectOk(await say('createProject', goal));
    const other = { ...about, projectId: shelf, name: 'Полка — Борис' };
    expectOk(await say('createProject', other));
    const lesson = { kind: 'study.lesson', key: 'e1:l1' };
    const task = { ...lesson, refs: {}, text: 'Урок 1', personIds: [VERA] };
    expectOk(await say('openAppTask', { ...task, polisId, goalId: site }));
    const done = { projectId: site, words: 'Прошла' };
    expectErr(await say('completeProject', done), 'PROJECT_INSIDE_OPEN');
    expectOk(await say('closeAppTask', { ...lesson, outcome: 'done' }));
    expectOk(await say('completeProject', done));

    const mine = { polisId, personId: VERA };
    const list = expectOk(
      (await school.ask('projects', 'listProjects', mine)) as Answer,
    ) as { projectId: string; closed: object }[];
    expect(list.map(({ projectId }) => projectId)).toEqual([site]);
    expect(list[0]?.closed).toMatchObject({ app: OWNER });
    expect(list[0]?.closed).not.toHaveProperty('by');
    const { records } = expectOk(await school.history(site));
    expect(records.map(({ kind, by, app }) => [kind, by, app])).toEqual([
      ['created', undefined, OWNER],
      ['completed', undefined, OWNER],
    ]);
  });

  it('без человека: вложенную хозяин заводит и начинает, сдаёт её человек', async () => {
    const { polisId, named } = await open();
    const school = named(OWNER);
    const say = async (uc: string, input: object) =>
      (await school.alone('projects', uc, input)) as Answer;
    const [top, module] = [testUuid('top'), testUuid('module')];
    const about = { polisId, result: 'Работает', managerId: BORIS };
    expectOk(
      await say('createProject', { ...about, projectId: top, name: 'Вера' }),
    );
    const inner = { goalId: top, projectId: module, name: 'Модуль 1' };
    expectOk(await say('addGoal', { ...inner, result: 'Пройден' }));

    const one = { projectId: module };
    expectOk(await say('startGoal', one));
    const sent = { ...one, ready: 'Сайт', where: 'В сети' };
    expectErr(await say('submitGoal', sent), 'ACCESS_DENIED');
    const goals = expectOk(
      (await school.ask('projects', 'listNestedGoals', {
        goalId: top,
      })) as Answer,
    );
    expect(goals).toMatchObject([{ projectId: module, step: 'started' }]);
    const { records } = expectOk(await school.history(module));
    expect(records.map(({ kind, by, app }) => [kind, by, app])).toEqual([
      ['created', undefined, OWNER],
      ['goalStarted', undefined, OWNER],
    ]);
  });

  it('участия человека и ушёл ли принимающий — гостю и самому приложению одно и то же', async () => {
    const { polisId, named } = await open();
    const school = named(OWNER);
    const act = async (path: string, input: object) => {
      const [module = '', uc = ''] = path.split('.');
      return expectOk((await school.ask(module, uc, input, ANNA)) as Answer);
    };
    const [flow, projectId] = [testUuid('flow'), testUuid('site')];
    const place = { parentId: polisId, polisId: flow, kind: 'project' };
    const led = { leaderId: ANNA, name: 'Поток', basis };
    await act('polis.foundPolis', { ...place, ...led });
    const vera = { polisId: flow, personId: VERA, basis };
    await act('polis.addParticipant', { ...vera, periodId: testUuid('p1') });
    const about = { polisId, ownPolisId: flow, name: 'Сайт', result: 'Есть' };
    await act('projects.createProject', { ...about, projectId });
    const read = async (module: string, uc: string, input: object) => {
      const own = expectOk((await school.ask(module, uc, input)) as Answer);
      const other = await school.alone(module, uc, input);
      expect(expectOk(other as Answer)).toEqual(own);
      return own;
    };
    const left = async () =>
      (
        (await read('projects', 'getProject', { projectId })) as {
          acceptorLeft?: boolean;
        }
      ).acceptorLeft;

    expect(await left()).toBeUndefined();
    const said = { projectId, acceptorId: VERA, reason: basis };
    await act('projects.assignAcceptor', said);
    expect(await left()).toBe(false);
    await act('polis.endParticipation', vera);
    await act('polis.setOutcome', { ...vera, outcome: 'Пройден' });
    expect(await left()).toBe(true);

    const name = 'listPersonParticipations';
    for (const input of [{}, { parentId: polisId }]) {
      const mine = { personId: VERA, ...input };
      const [one, ...others] = (await read('polis', name, mine)) as object[];
      expect(others).toEqual([]);
      expect(one).toMatchObject({
        polis: { ...{ polisId: flow, name: 'Поток' }, parentId: polisId },
        periods: [{ periodId: testUuid('p1'), gone: { how: 'ended', basis } }],
        outcome: { text: 'Пройден', by: { personId: ANNA, name: 'Анна' } },
      });
      expect(one).not.toHaveProperty('polis.closed');
    }
    expect(await read('polis', name, { personId: BORIS })).toEqual([]);
    const wrong = { personId: VERA, parentId: testUuid('nowhere') };
    const missing = await school.ask('polis', name, wrong);
    expect(expectErr(missing as Answer, 'POLIS_NOT_FOUND')).toMatchObject({
      payload: { polisId: wrong.parentId },
    });
  });

  it('задачи приложения: имя — из источника; открыла, сверила, закрыла; людям — TASK_OF_APP', async () => {
    const { polisId, named } = await open();
    const [shop, school] = [named('shop'), named(OWNER)];
    const say = async (uc: string, input: object, app = school) =>
      (await app.alone('projects', uc, input)) as Answer;
    const [kind, refs] = ['joinRequest', { groupId: 'g1' }];
    // Вера в «Школе» не состоит: приложение зовёт и таких.
    const about = { refs, text: 'Заявка', personIds: [VERA], polisId };
    const task = { kind, key: 'k1', ...about };

    expectErr(await say('openAppTask', task, shop), 'ACCESS_DENIED');
    const opened = expectOk(await say('openAppTask', task));
    const { taskId } = opened as { taskId: string };
    expect(opened).toEqual({ taskId, openedFor: [VERA] });
    // Её же операцию позвал человек: задача всё равно от приложения.
    const more = { ...task, text: 'Заявка в группу' };
    const again = expectOk(
      (await school.pass('projects', 'openAppTask', more, ANNA)) as Answer,
    );
    expect(again).toEqual({ taskId, openedFor: [] });

    const mine = { personId: VERA };
    const read = await school.ask('projects', 'listPersonTasks', mine);
    const [first] = expectOk(read as Answer) as { since: number }[];
    const since = first?.since;
    expect(first).toEqual({
      ...{ taskId, polis: { polisId, name: 'Школа' }, text: more.text },
      ...{ state: 'open', since },
      app: { name: OWNER, kind, key: 'k1', refs, since },
    } as never);

    const done = { taskId };
    for (const how of ['ask', 'pass'] as const) {
      const res = await school[how]('projects', 'completeTask', done, ANNA);
      const { payload } = expectErr(res as Answer, 'TASK_OF_APP');
      expect(payload as unknown).toEqual({ app: OWNER });
    }

    const wrong = { ...about, key: 'k3', polisId: testUuid('nowhere') };
    const items = [{ ...about, key: 'k2' }, wrong];
    const synced = expectOk(await say('syncAppTasks', { kind, items }));
    const refused = [{ key: 'k3', code: 'POLIS_NOT_FOUND' }];
    expect(synced).toEqual({ opened: 1, closed: 1, refused });

    const end = { kind, key: 'k2', outcome: 'done' };
    expect(expectOk(await say('closeAppTask', end, shop))).toEqual({
      closed: false,
    });
    expect(expectOk(await say('closeAppTask', end))).toEqual({ closed: true });
    const { records } = expectOk(await school.history(taskId));
    expect(records.map(({ kind, app }) => [kind, app])).toEqual([
      ['appOpened', OWNER],
      ['appChanged', OWNER],
      ['appClosed', OWNER],
    ]);
    expect(records[0]).toMatchObject({ people: [{ personId: VERA }] });
  });

  // Временно, 270.
  it('перенос прошлой цели: дни видны у цели и урока, повтор и отказы', async () => {
    const { polisId, named } = await open();
    const [shop, school] = [named('shop'), named(OWNER)];
    const day = '2025-05-04';
    const past = { day, imported: true };
    const lesson = { key: 'e1:l1', text: 'Урок 1', from: day, to: day };
    const projectId = testUuid('past');
    const goal = {
      ...{ projectId, polisId, name: 'Сайт — Вера', result: 'Есть', day },
      ...{ managerId: BORIS, personId: VERA, kind: 'study.lesson' },
      lessons: [{ ...lesson, outcome: 'done' }],
      closed: { outcome: 'completed', day, words: 'Сдан' },
    };
    const say = async (input: object, app = school) =>
      (await app.alone('projects', 'importGoal', input)) as Answer;

    expectErr(await say(goal, shop), 'ACCESS_DENIED');
    const later = { ...goal, day: '2999-01-01' };
    expect(expectErr(await say(later), 'PROJECT_DAY_AHEAD')).toMatchObject({
      payload: { day: '2999-01-01' },
    });
    expect(expectOk(await say(goal))).toEqual({ projectId, imported: true });
    expect(expectOk(await say(goal))).toEqual({ projectId, imported: false });

    const read = async (uc: string, input: object) =>
      expectOk((await school.ask('projects', uc, input)) as Answer);
    expect(await read('getProject', { projectId })).toMatchObject({
      ...{ state: 'completed', happened: past },
      closed: { app: OWNER, happened: past },
    });
    const [task] = (await read('listTasks', { polisId })) as {
      taskId: string;
    }[];
    expect(task).toMatchObject({ happened: past, closed: { happened: past } });
    const { records } = expectOk(await school.history(task?.taskId ?? ''));
    expect(records).toMatchObject([
      { kind: 'appOpened', app: OWNER, happened: past },
      { kind: 'appClosed', app: OWNER, happened: past },
    ]);

    // Внутри другой и с уроками: начата тем же днём.
    const outer = testUuid('student');
    const about = { projectId: outer, polisId, name: 'Вера', result: 'Есть' };
    const top = { ...about, managerId: BORIS };
    expectOk((await school.alone('projects', 'createProject', top)) as Answer);
    const inner = { ...goal, projectId: testUuid('inner'), goalId: outer };
    const closed = { outcome: 'stopped', day, reason: 'Ушла' };
    const lessons = [{ ...lesson, key: 'e2:l1', outcome: 'done' }];
    expectOk(await say({ ...inner, lessons, closed }));
    expect(await read('listNestedGoals', { goalId: outer })).toMatchObject([
      { projectId: inner.projectId, state: 'stopped', step: 'started' },
    ]);
    const { records: steps } = expectOk(await school.history(inner.projectId));
    expect(steps).toMatchObject([
      { kind: 'created', app: OWNER, happened: past },
      { kind: 'goalStarted', app: OWNER, happened: past },
      { kind: 'stopped', app: OWNER, happened: past },
    ]);
  });

  it('чтения задач: «мои» по приложению, «Я поручил», все открытые приложения', async () => {
    const { polisId, named } = await open();
    const school = named(OWNER);
    const people = { personIds: [VERA], polisId };
    const row = (kind: string, key: string, since: number) => {
      const task = { kind, key, refs: {}, text: `Заявка ${key}`, ...people };
      return { ...task, since };
    };
    for (const input of [row('join', 'k1', 9), row('back', 'k2', 5)]) {
      const res = await school.alone('projects', 'openAppTask', input);
      expectOk(res as Answer);
    }
    const [taskId, reason] = [testUuid('errand'), 'Уезжаю'];
    const errand = { taskId, polisId, text: 'Позвонить', assigneeId: BORIS };
    for (const [uc, input, who] of [
      ['createTask', errand, ANNA],
      ['declineTask', { taskId, reason }, BORIS],
    ] as const) {
      expectOk((await school.ask('projects', uc, input, who)) as Answer);
    }

    // Гостю и самому приложению — одно и то же.
    type Row = { taskId: string; app?: { key: string }; people?: object[] };
    const read = async (uc: string, input: object) => {
      const own = expectOk((await school.ask('projects', uc, input)) as Answer);
      const other = await school.alone('projects', uc, input);
      expect(expectOk(other as Answer)).toEqual(own);
      return own as Row[];
    };
    const keys = async (uc: string, input: object) =>
      (await read(uc, input)).map(({ app }) => app?.key);

    const mine = { personId: VERA };
    const all = ['k2', 'k1'];
    expect(await keys('listPersonTasks', mine)).toEqual(all);
    const [byApp, byShop] = [OWNER, 'shop'].map((app) => ({ ...mine, app }));
    expect(await keys('listPersonTasks', byApp ?? {})).toEqual(all);
    expect(await keys('listPersonTasks', byShop ?? {})).toEqual([]);

    expect(await keys('listAppTasks', { app: OWNER })).toEqual(all);
    const back = { app: OWNER, kind: 'back' };
    expect(await read('listAppTasks', back)).toMatchObject([
      {
        ...{ polis: { polisId, name: 'Школа' }, state: 'open' },
        ...{ app: { name: OWNER, key: 'k2', since: 5 }, vacant: false },
        people: [{ person: { personId: VERA, name: 'Вера' }, left: false }],
      },
    ]);
    expect(await keys('listAppTasks', { app: 'shop' })).toEqual([]);

    const boris = { personId: BORIS, name: 'Борис' };
    expect(await read('listAuthoredTasks', { personId: ANNA })).toMatchObject([
      {
        ...{ taskId, state: 'declined', assignee: { person: boris } },
        closed: { by: boris, reason: { text: reason } },
      },
    ]);
    expect(await read('listAuthoredTasks', mine)).toEqual([]);
  });
});

it('в памяти: приложение себя не назвало — полису с хозяином оно чужое, прочие меняет', async () => {
  const app = consumer({ companies });
  const [school, bakery] = companies.map(({ polisId }) => polisId);
  const rename = { polisId: school, name: 'Наша' };
  expectOther(await app.ask('polis', 'renamePolis', rename, ANNA));
  const trace = Trace.fromRequest({
    ...{ requestId: 'r-1', channel: { name: OWNER } },
  });
  expectOther(await app.ask('polis', 'renamePolis', rename, ANNA, trace));
  const free = { polisId: bakery, name: 'Булочная' };
  expectOk(await app.ask('polis', 'renamePolis', free, VERA));
});
