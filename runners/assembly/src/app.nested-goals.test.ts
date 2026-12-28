import { beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { EventFile } from '@polis/be-app';
import { ProjectJsonRepo } from '@polis/be-projects';
import { Trace, UserCaller } from 'dmg-core';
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

// Вложенные цели — приложение целиком, данные на диске. Каждый шаг — новое
// приложение, как новый процесс.

const dir = useTempDir('app-nested-goals-');
const T0 = Date.UTC(2027, 0, 11);
/**
 * Нурболат ведёт компанию, Марат — второй организатор; Вера ведёт проект для
 * заказчика, Олег — его часть; Гульнара — участница, говорит за заказчика.
 */
const [LEADER, MARAT, VERA, OLEG, GULNARA] = [
  testUuid('nurbolat'),
  testUuid('marat'),
  testUuid('vera'),
  testUuid('oleg'),
  testUuid('gulnara'),
];
const NAMES = {
  ...{ [LEADER]: 'Нурболат', [MARAT]: 'Марат', [VERA]: 'Вера' },
  ...{ [OLEG]: 'Олег', [GULNARA]: 'Гульнара' },
};
const people = Object.entries(NAMES).map(([uuid, name], at) =>
  person({ uuid, name, telegramId: 1001 + at }),
);

const send = (path: string, input: object, by: string, app = 'cli') => {
  const [module = '', uc = ''] = path.split('.');
  return new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => T0 },
  ).dispatchByName(
    module,
    { uc, input },
    new UserCaller({ uuid: by }),
    Trace.fromRequest({
      requestId: crypto.randomUUID(),
      channel: { name: app },
    }),
  );
};
const act = async <T = { projectId: string }>(
  path: string,
  input: object,
  by = MARAT,
  app?: string,
) => expectOk(await send(path, input, by, app)) as T;

const basis = 'так решили';
const reason = basis;
let company: string;
let site: string;

/** Проект заказчика: ведёт Вера, организатором она не состоит. */
const create = async (name: string, customer?: string) => {
  const made = { polisId: company, name, result: 'Есть', managerId: VERA };
  const input = { ...made, customer };
  return (await act('projects.createProject', input)).projectId;
};
beforeEach(async () => {
  const input = { name: 'u7-dev', leaderId: LEADER, organizerIds: [MARAT] };
  const made = { ...input, basis };
  ({ polisId: company } = await act<{ polisId: string }>(
    'polis.registerPolis',
    made,
    LEADER,
  ));
  for (const personId of [VERA, OLEG]) {
    const accepted = { polisId: company, personId, voice: false, basis };
    await act('polis.acceptMember', accepted);
  }
  site = await create('Сайт', 'Клиника');
});

const addTo = (goalId: string, name: string, extra: object = {}, by = VERA) =>
  send('projects.addGoal', { goalId, name, result: 'Есть', ...extra }, by);
const add = async (goalId: string, name: string, extra: object = {}) =>
  (expectOk(await addTo(goalId, name, extra)) as { projectId: string })
    .projectId;
const start = (projectId: string, by = VERA) =>
  act('projects.startGoal', { projectId }, by);
const sent = { ready: 'Макет', where: 'figma' };
const submit = (projectId: string, by = VERA) =>
  act('projects.submitGoal', { projectId, ...sent }, by);
const accept = (projectId: string, by: string, said: object = {}) => {
  const input = { projectId, words: 'Да', basis: 'own', ...said };
  return send('projects.acceptGoal', input, by);
};

type Row = {
  readonly uuid: string;
  readonly name: string;
  readonly state: string;
  readonly nested?: { readonly goalId: string; readonly order: number };
};
/** Строки дел на диске: порядок и место, как они записаны. */
const rows = async (): Promise<readonly Row[]> =>
  Bun.file(dir().file('projects.project.json')).json();
const rowOf = async (projectId: string) =>
  (await rows()).find(({ uuid }) => uuid === projectId);
const orderIn = async (goalId: string) =>
  (await rows())
    .filter(({ nested }) => nested?.goalId === goalId)
    .toSorted((a, b) => (a.nested?.order ?? 0) - (b.nested?.order ?? 0))
    .map(({ name }) => name);
const history = async (projectId: string) =>
  (
    await act<{ records: readonly { readonly kind: string }[] }>(
      'history.getHistory',
      { objectId: projectId },
    )
  ).records;

describe('вложенные цели: приложение целиком', () => {
  it('В1, В14: вернули и приняли со слов заказчика верхней; слова исправили', async () => {
    const [menu] = [
      await add(site, 'Меню'),
      await add(site, 'Каталог'),
      await add(site, 'Поиск'),
    ];
    const said = { basis: 'customer', saidBy: 'Анна' };
    await start(menu);
    await submit(menu);
    const back = { projectId: menu, words: 'Нет цен', ...said };
    await act('projects.returnGoal', back, VERA);
    await submit(menu);
    expectOk(await accept(menu, VERA, said));

    expect(await orderIn(site)).toEqual(['Меню', 'Каталог', 'Поиск']);
    const customer = { customer: 'Клиника', saidBy: 'Анна' };
    expect(await rowOf(menu)).toMatchObject({
      ...{ state: 'completed', closed: { by: VERA } },
      nested: {
        returned: { times: 1, words: { text: 'Нет цен' }, ...customer },
        acceptance: { basis: 'customer', ...customer },
      },
    });

    const fix = (record: number, field: string) =>
      act(
        'projects.correctWords',
        { projectId: menu, record, field, text: 'Точнее' },
        VERA,
      );
    await fix(3, 'ready');
    await fix(4, 'words');
    await fix(6, 'words');
    const [vera, now] = [{ personId: VERA, name: 'Вера' }, { text: 'Точнее' }];
    expect((await history(menu)).slice(0, 6)).toMatchObject([
      { kind: 'created', goal: { projectId: site, name: 'Сайт' } },
      { kind: 'goalStarted', by: vera },
      { kind: 'goalSubmitted', by: vera, ready: now },
      { kind: 'goalReturned', by: vera, words: now, ...customer },
      { kind: 'goalSubmitted', ready: { text: 'Макет' } },
      { kind: 'completed', words: now, acceptance: customer },
    ]);
  });

  it('В2: руководитель внешней, не организатор, заводит, сдаёт и принимает', async () => {
    const menu = await add(site, 'Меню', { managerId: OLEG });
    const deep = await add(menu, 'Цены');
    await start(menu, OLEG);
    // Внук открыт: внешнюю над ним не сдать.
    const held = { projectId: menu, ...sent };
    const inside = await send('projects.submitGoal', held, OLEG);
    expectErr(inside, 'PROJECT_INSIDE_OPEN');
    await start(deep);
    await submit(deep);
    // Прямая внешняя внука — «Меню», её ведёт Олег: Вера выше.
    expectErr(await accept(deep, VERA), 'ACCESS_DENIED');
    expectErr(await accept(deep, MARAT), 'ACCESS_DENIED');
    expectOk(await accept(deep, OLEG));
    await submit(menu, OLEG);
    expectErr(await accept(menu, OLEG), 'ACCESS_DENIED');
    expectOk(await accept(menu, VERA));
  });

  it('В3: назван у внешней — принимает внутри она, но не внука; ушла — никто', async () => {
    const periodId = testUuid('period');
    const gulnara = { polisId: company, personId: GULNARA };
    await act('polis.addParticipant', { ...gulnara, periodId });
    const named = { projectId: site, acceptorId: GULNARA, reason };
    await act('projects.assignAcceptor', named);
    const menu = await add(site, 'Меню');
    const deep = await add(menu, 'Цены', { managerId: OLEG });
    await start(deep);
    await submit(deep);
    expectErr(await accept(deep, GULNARA), 'ACCESS_DENIED');
    expectOk(await accept(deep, VERA));
    await start(menu);
    await submit(menu);
    for (const by of [MARAT, VERA]) {
      expectErr(await accept(menu, by), 'ACCESS_DENIED');
    }
    await act('polis.endParticipation', { ...gulnara, basis });
    for (const by of [GULNARA, MARAT, VERA]) {
      expectErr(await accept(menu, by), 'ACCESS_DENIED');
    }
    const other = { projectId: site, acceptorId: MARAT, reason };
    await act('projects.assignAcceptor', other);
    expectOk(await accept(menu, MARAT));
  });

  it('В7, В30: имена держат соседние; перед одной и той же — порядок верный', async () => {
    const shop = await create('Магазин');
    await add(shop, 'Меню');
    await add(site, 'Сайт');
    const last = await add(site, 'Меню');
    await add(site, 'Первая', { before: last });
    await add(site, 'Вторая', { before: last });
    expect(await orderIn(site)).toEqual(['Сайт', 'Первая', 'Вторая', 'Меню']);
    await act('projects.stopProject', { projectId: last, reason });
    expectErr(await addTo(site, 'меню'), 'PROJECT_NAME_TAKEN');
  });

  it('В8: в цели либо стадии, либо вложенные', async () => {
    const plan = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
    await add(site, 'Меню');
    const stage = { projectId: site, ...plan };
    const busy = await send('projects.addStage', stage, VERA);
    expectErr(busy, 'PROJECT_PLAN_BUSY');
    const shop = await create('Магазин');
    await act('projects.addStage', { projectId: shop, ...plan }, VERA);
    expectErr(await addTo(shop, 'Меню'), 'PROJECT_PLAN_BUSY');
  });

  it('В12: повтор — PROJECT_ID_TAKEN, и когда внешнюю сдали и закрыли', async () => {
    const menu = await add(site, 'Меню');
    const projectId = testUuid('price');
    await add(menu, 'Цены', { projectId });
    const again = async () => {
      for (const name of ['Цены', 'Другое']) {
        const res = await addTo(menu, name, { projectId });
        expectErr(res, 'PROJECT_ID_TAKEN');
      }
    };
    await again();
    await act('projects.stopProject', { projectId, reason });
    await start(menu);
    await submit(menu);
    await again();
    expectErr(await addTo(menu, 'Ещё'), 'PROJECT_GOAL_WRONG_STATE');
    const twice = { projectId: menu, ...sent };
    const res = await send('projects.submitGoal', twice, VERA);
    expectErr(res, 'PROJECT_GOAL_WRONG_STATE');
    expectOk(await accept(menu, VERA));
    await again();
    expectErr(await addTo(menu, 'Ещё'), 'PROJECT_CLOSED');
  });

  it('В27: чужому приложению — отказ на всех пяти, ничего не записано', async () => {
    const happened = { day: '2026-12-01', imported: true };
    const past = await addTo(site, 'Прошлая', { happened });
    expectErr(past, 'POLIS_OWNER_APP_ABSENT');
    const [next, started, waiting] = [
      await add(site, 'Меню'),
      await add(site, 'Каталог'),
      await add(site, 'Поиск'),
    ];
    for (const projectId of [started, waiting]) await start(projectId);
    await submit(waiting);
    const own = { polisId: company, ownerApp: 'u7-dev', basis };
    await act('polis.setOwnerApp', own, LEADER);
    const files = ['projects.project.json', 'events.json'];
    const read = () =>
      Promise.all(files.map((name) => Bun.file(dir().file(name)).text()));
    const before = await read();
    const said = { projectId: waiting, words: 'Да', basis: 'own' };
    const steps = [
      ['addGoal', { goalId: site, name: 'Ещё', result: 'Есть' }],
      ['startGoal', { projectId: next }],
      ['submitGoal', { projectId: started, ...sent }],
      ['acceptGoal', said],
      ['returnGoal', said],
    ] as const;
    for (const [uc, input] of steps) {
      const res = await send(`projects.${uc}`, input, VERA, 'open-school');
      expectErr(res, 'POLIS_OWNER_APP_OTHER');
    }
    expect(await read()).toEqual(before);
    for (const [uc, input] of steps.slice(0, 4)) {
      await act(`projects.${uc}`, input, VERA, 'u7-dev');
    }
  });
});

const stop = (projectId: string, by = MARAT) =>
  send('projects.stopProject', { projectId, reason }, by);
/** Внешняя, три вложенные — впереди, принятая и в работе — и внук в последней. */
const seedTree = async () => {
  const [menu, cart, search] = [
    await add(site, 'Меню'),
    await add(site, 'Каталог'),
    await add(site, 'Поиск'),
  ];
  const deep = await add(search, 'Фильтры');
  for (const id of [cart, search]) await start(id);
  await submit(cart);
  expectOk(await accept(cart, VERA));
  return { menu, cart, search, deep };
};
const diskOf = (name: string) => Bun.file(dir().file(name)).text();
const PROJECTS = 'projects.project.json';

describe('остановка дерева на диске', () => {
  it('В5: одной записью файла; у каждой в истории — с какой остановлена', async () => {
    const { menu, cart, search, deep } = await seedTree();
    const accepted = await rowOf(cart);
    const write = spyOn(ProjectJsonRepo.prototype, 'saveAll');
    expectOk(await stop(site));
    expect(write).toHaveBeenCalledTimes(1);
    write.mockRestore();
    expect(await rowOf(cart)).toEqual(accepted as Row);
    for (const id of [menu, search, deep]) {
      expect(await rowOf(id)).toMatchObject({ state: 'stopped' });
      expect((await history(id)).at(-1)).toMatchObject({
        ...{ kind: 'stopped', reason: { text: reason }, stoppedWith: site },
      });
    }
    const last = (await history(site)).at(-1);
    expect(last).toMatchObject({ kind: 'stopped', reason: { text: reason } });
    expect(last).not.toHaveProperty('stoppedWith');
  });

  it('открытая задача у внука — отказ, файл прежний', async () => {
    const { deep } = await seedTree();
    const task = { polisId: company, goalId: deep, text: 'Позвонить' };
    await act('projects.createTask', { ...task, assigneeId: OLEG });
    const before = await diskOf(PROJECTS);
    expectErr(await stop(site), 'PROJECT_INSIDE_OPEN');
    expect(await diskOf(PROJECTS)).toBe(before);
  });

  it('обрыв до файла дел — не изменилось ничего, повтор останавливает всё', async () => {
    const { menu, search, deep } = await seedTree();
    const files = () => Promise.all([PROJECTS, 'events.json'].map(diskOf));
    const before = await files();
    const write = spyOn(ProjectJsonRepo.prototype, 'saveAll');
    write.mockRejectedValueOnce(new Error('диск'));
    expectErr(await stop(site), 'SERVER_INTERNAL');
    write.mockRestore();
    expect(await files()).toEqual(before);

    expectOk(await stop(site));
    for (const id of [site, menu, search, deep]) {
      expect(await rowOf(id)).toMatchObject({ state: 'stopped' });
      expect((await history(id)).at(-1)).toMatchObject({ kind: 'stopped' });
    }
  });

  // D-PL-34: файл дел записан, events.json — нет.
  it('обрыв между файлами — остановлены все, записей нет ни у одной; повтор — PROJECT_CLOSED', async () => {
    const { menu, cart, search, deep } = await seedTree();
    const all = [site, menu, search, deep];
    const before = await diskOf('events.json');
    const put = spyOn(EventFile.prototype, 'put');
    put.mockRejectedValueOnce(new Error('диск'));
    // Человек видит сбой, хотя дерево уже остановлено.
    expectErr(await stop(site), 'SERVER_INTERNAL');
    put.mockRestore();
    expect(await diskOf('events.json')).toBe(before);
    for (const id of all) {
      expect(await rowOf(id)).toMatchObject({
        ...{ state: 'stopped', closed: { reason: { text: reason } } },
      });
      expect(await history(id)).not.toContainEqual(
        expect.objectContaining({ kind: 'stopped' }),
      );
    }
    expect(await rowOf(cart)).toMatchObject({ state: 'completed' });

    // Повтор узнаёт исход, половины дерева не бывает; записей он не вернёт.
    for (const id of all) {
      const { payload } = expectErr(await stop(id), 'PROJECT_CLOSED');
      expect(payload).toEqual({ state: 'stopped' });
    }
    expect(await diskOf('events.json')).toBe(before);
    // Дела читаются и дальше: у внешней чужих следов нет.
    await act('projects.getProject', { projectId: site });
  });
});

type Seen = {
  readonly projectId: string;
  readonly name: string;
  readonly step: string;
  readonly acceptors: readonly { readonly personId: string }[];
  readonly [field: string]: unknown;
};
const nested = (input: object = { polisId: company }) =>
  act<readonly Seen[]>('projects.listNestedGoals', input, OLEG);
const awaiting = () =>
  act<readonly Seen[]>(
    'projects.listAwaitingGoals',
    { polisId: company },
    OLEG,
  );
const cardOf = (projectId: string) =>
  act<{ readonly nested?: Seen; readonly goals?: object }>(
    'projects.getProject',
    { projectId },
    OLEG,
  );

describe('чтения вложенных: приложение целиком', () => {
  it('В9, В15: сдана на третьем уровне, возвращена — видна в ждущих и по id', async () => {
    const { search, deep } = await seedTree();
    expect(await awaiting()).toEqual([]);
    await start(deep);
    await submit(deep);
    const within = [
      { projectId: site, name: 'Сайт' },
      { projectId: search, name: 'Поиск' },
    ];
    expect(await awaiting()).toMatchObject([
      { projectId: deep, step: 'submitted', within, customer: 'Клиника' },
    ]);
    const back = { projectId: deep, words: 'Нет цен', basis: 'own' };
    await act('projects.returnGoal', back, VERA);
    const [seen] = await awaiting();
    const vera = { personId: VERA, name: 'Вера' };
    expect(seen).toMatchObject({
      ...{ step: 'started', within, acceptors: [vera] },
      submission: { by: vera, at: T0 },
      returned: { by: vera, at: T0, words: { text: 'Нет цен' }, times: 1 },
    });
    expect((await cardOf(deep)).nested).toEqual(seen as Seen);
    expectOk(await stop(deep));
    expect(await awaiting()).toEqual([]);
  });

  it('В26: по полису — все; у внешней — счёт, у верхней без вложенных его нет', async () => {
    const { menu, cart, search, deep } = await seedTree();
    const shop = await create('Магазин');
    await add(shop, 'Меню');
    const all = await nested();
    expect(all).toHaveLength(5);
    expect(all.map(({ projectId }) => projectId)).toEqual(
      expect.arrayContaining([menu, cart, search, deep]),
    );
    expect((await nested({ goalId: site })).map(({ name }) => name)).toEqual([
      ...['Меню', 'Каталог', 'Поиск'],
    ]);
    expect((await cardOf(site)).goals).toEqual({
      ...{ accepted: 1, done: 0, submitted: 0, started: 1 },
      ...{ total: 3, stopped: 0 },
    });
    expect((await cardOf(deep)).goals).toBeUndefined();
  });

  it('В18: сменили у внешней — acceptors внутри новые', async () => {
    const menu = await add(site, 'Меню');
    const who = async () => {
      const [row] = await nested({ goalId: site });
      return row?.acceptors.map(({ personId }) => personId);
    };
    expect(await who()).toEqual([VERA]);
    const manager = { projectId: site, managerId: OLEG, reason };
    await act('projects.assignManager', manager);
    expect(await who()).toEqual([OLEG]);
    const acceptor = { projectId: site, acceptorId: MARAT, reason };
    await act('projects.assignAcceptor', acceptor);
    expect(await who()).toEqual([MARAT]);
    const own = { projectId: menu, acceptorId: LEADER, reason };
    await act('projects.assignAcceptor', own);
    expect(await who()).toEqual([LEADER]);
  });

  it('открытая вложенная — своей строкой в listOpenProjects', async () => {
    await seedTree();
    const open = await act<readonly { readonly address: string }[]>(
      'projects.listOpenProjects',
      {},
    );
    expect(open.map(({ address }) => address).toSorted()).toEqual([
      ...['u7-dev/Сайт', 'u7-dev/Сайт/Меню'],
      ...['u7-dev/Сайт/Поиск', 'u7-dev/Сайт/Поиск/Фильтры'],
    ]);
  });
});
