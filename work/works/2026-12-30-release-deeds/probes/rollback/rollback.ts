// Запускает run.sh: корень нового кода и каталог с прежними service и client.
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { type Identified, SystemCaller, Trace, UserCaller } from 'dmg-core';
import {
  ApiApp,
  FeedEndpoint,
  FeedReader,
  JsonFile,
  MemoryFeed,
} from 'dmg-core/app';
import { MemoryLogger, testAppContext, testUuid } from 'dmg-core/testing';
import { person } from 'open-users/connect';

const [root = '', out = ''] = Bun.argv.slice(2);
type Res = { ok: boolean; value?: unknown; error?: unknown };
/** Что нужно от сборки любой версии. */
type AnyApp = {
  dispatchByName(m: string, c: object, by: unknown, t: Trace): Promise<Res>;
  runJobs(): Promise<Record<string, Res | undefined>>;
  startSending(): (() => Promise<void>) | undefined;
  checkData(): Promise<number>;
};
type Server = { readonly url: string; stop(): Promise<void> };
const kitOf = async (at: string) => ({
  at,
  App: (await import(`${at}/runners/assembly/src/app.ts`)).App,
  run: (await import(`${at}/runners/client/src/main.ts`)).run,
  Keys: (await import(`${at}/runners/service/src/intake-keys.ts`)).IntakeKeys,
  ...(await import(`${at}/runners/service/src/intake-server.ts`)),
  ...(await import(`${at}/runners/service/src/polis-server.ts`)),
});
type Kit = Awaited<ReturnType<typeof kitOf>>;
const now = await kitOf(root);
const before = await kitOf(`${out}/service`);
const connect = await import(`${out}/client/connect/src/index.ts`);

const [ANNA, OLEG] = [testUuid('anna'), testUuid('oleg')];
const people = [
  person({ uuid: ANNA, name: 'Анна', telegramId: 1 }),
  person({ uuid: OLEG, name: 'Олег', telegramId: 2 }),
];
const KEY = 'a'.repeat(43);
const DEV = 'u7-dev';
const basis = 'так решили';
const HOUR = 3_600_000;
/** Полдень понедельника 11 января 2027 по Asia/Oral. */
let clock = Date.UTC(2027, 0, 11, 7);
const span = { from: '2027-01-01', to: '2027-02-10' };
const hours = { from: Date.UTC(2027, 0, 1), to: Date.UTC(2027, 1, 10) };

const dir = join(out, 'data');
const home = mkdtempSync(join(out, 'home-'));
const feed = new MemoryFeed({ clock: Date.now });
const { handle } = new FeedEndpoint({ feed, logger: new MemoryLogger() });
const bus = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: handle });
/** Без модели итогов дня нет; эта отвечает всегда одно. */
const model = Bun.serve({
  ...{ hostname: '127.0.0.1', port: 0 },
  fetch: () => {
    const content = JSON.stringify({ text: 'Вместе', people: [], drop: [] });
    return Response.json({ choices: [{ message: { content } }] });
  },
});
let failed = 0;
const check = (what: string, isRight: boolean, saw?: unknown) => {
  console.log(`  ${isRight ? 'да ' : 'НЕТ'} ${what}`);
  if (isRight) return;
  failed += 1;
  if (saw !== undefined) console.log(JSON.stringify(saw, null, 1));
};
const has = (whole: unknown, part: unknown): boolean => {
  if (typeof part !== 'object' || part === null) return whole === part;
  if (typeof whole !== 'object' || whole === null) return false;
  if (Array.isArray(part) && part.length !== (whole as unknown[]).length)
    return false;
  return Object.entries(part).every(([key, value]) =>
    has((whole as Record<string, unknown>)[key], value),
  );
};

const user = new UserCaller<Identified>({ uuid: ANNA });
const alone = new SystemCaller<Identified>({
  ...{ module: 'desk', kind: 'job', name: 'read' },
});
type Service = {
  readonly app: AnyApp;
  /** Действие человека из приложения или `cli`. */
  act(path: string, input: object, name?: string): Promise<Res>;
  /** Команда на ноутбуке: код и напечатанное. */
  say(kit: Kit, project: string, ...args: string[]): Promise<[number, string]>;
  /** Чтение приложения-соседа: клиент из тега, сервис по HTTP. */
  ask(path: string, input: object): Promise<Res>;
};
/** Сервис этой версии на общих данных. */
const on = async (
  kit: Kit,
  work: (service: Service) => Promise<void>,
  at = dir,
) => {
  const logger = new MemoryLogger();
  const app = new kit.App(
    {
      ...{ mode: 'test', dataDir: at, users: { people } },
      feedUrl: `http://127.0.0.1:${bus.port}`,
      model: { url: `http://127.0.0.1:${model.port}`, name: 'm', key: 'k' },
    },
    { logger, clock: () => clock },
  ) as AnyApp;
  const pair = `${KEY}:${ANNA}`;
  const keys = kit.Keys.parse(pair, KEY);
  const intake: Server = kit.IntakeServer.start(app, { port: 0, keys }, logger);
  const server: Server = kit.PolisServer.start(app, 0, logger);
  const stop = app.startSending();
  const { app: context } = testAppContext({ mode: 'test' });
  const source = { url: server.url, app: DEV };
  const neighbour = new ApiApp<Identified>(
    context,
    ['polis', 'projects', 'labor', 'reports', 'history', 'apps'].map((name) =>
      connect[name](source),
    ),
  );
  const split = (path: string) => path.split('.') as [string, string];
  try {
    await work({
      app,
      act: (path, input, name = 'cli') => {
        const [module, uc] = split(path);
        const requestId = crypto.randomUUID();
        const trace = Trace.fromRequest({ requestId, channel: { name } });
        return app.dispatchByName(module, { uc, input }, user, trace);
      },
      say: async (client, project, ...args) => {
        const config = {
          url: intake.url,
          key: KEY,
          projects: { '/w': project },
        };
        const file = join(home, '.config/polis-client/config.json');
        await Bun.write(file, JSON.stringify(config));
        const said: string[] = [];
        const code = await client.run(args, {
          ...{ home, cwd: '/w', now: () => clock, stdin: async () => '' },
          log: (line: string) => said.push(line),
          fail: (line: string) => said.push(line),
        });
        return [code, said.join('\n')];
      },
      ask: (path, input) => {
        const [module, uc] = split(path);
        const trace = Trace.fromRequest({ requestId: crypto.randomUUID() });
        const command = { uc, input } as never;
        return neighbour.dispatchByName(module, command, alone, trace) as never;
      },
    });
  } finally {
    await stop?.();
    await intake.stop();
    await server.stop();
  }
};
const value = <T>(res: Res) => {
  if (!res.ok) throw new Error(JSON.stringify(res.error));
  return res.value as T;
};

/** `readable` из скрипта выкатки этой версии — на копии данных. */
const readable = (kit: Kit, script: string) => {
  const copy = join(kit === now ? out : kit.at, 'data');
  if (kit !== now) cpSync(dir, copy, { recursive: true });
  // Пути в скрипте — от корня версии; у новой каталог данных свой.
  const code =
    kit === now
      ? `ln -sfn "${root}"/{backend,platform,node_modules} . && `
      : '';
  const { exitCode, stderr } = Bun.spawnSync(
    ['bash', '-euc', `${code}BUN=bun; . "${out}/${script}"; readable`],
    { cwd: kit === now ? out : kit.at, stdin: 'ignore' },
  );
  if (kit !== now) rmSync(copy, { recursive: true });
  check(`readable: ${script}`, exitCode === 0, stderr.toString());
};

type Place = {
  readonly name: string;
  readonly polisId: string;
  readonly projectId: string;
  /** Цели по имени и задачи по тексту. */
  readonly ids: Record<string, string>;
};
const places: Place[] = [];
type Named = { projectId: string; name: string };
type Errand = { taskId: string; text: string };
const goalsOf = async ({ ask }: Service, { projectId }: Place) =>
  value<Named[]>(await ask('projects.listNestedGoals', { goalId: projectId }));
const tasksOf = async ({ ask }: Service, { polisId }: Place) =>
  value<Errand[]>(await ask('projects.listTasks', { polisId }));

/** Все чтения соседа о месте, по имени и доводам. */
const readAll = async ({ ask }: Service, place: Place) => {
  const { polisId, projectId, ids } = place;
  const asks: [string, object][] = [
    ['polis.getPolis', { polisId }],
    ['polis.getParticipants', { polisId }],
    ['projects.listProjects', { polisId }],
    ['projects.listProjects', { polisId, personId: ANNA }],
    ['projects.getProject', { projectId }],
    ['projects.listNestedGoals', { goalId: projectId }],
    ['projects.listNestedGoals', { polisId }],
    ['projects.listAwaitingGoals', { polisId }],
    ['projects.listTasks', { polisId }],
    ['projects.getCurrent', { polisId }],
    ['projects.listPersonTasks', { personId: ANNA }],
    ['projects.listAuthoredTasks', { personId: ANNA }],
    ['projects.listAppTasks', { app: DEV }],
    ['labor.getProjectWork', { projectId, ...hours, nested: true }],
    [
      'reports.listReports',
      { polisId, ...span, timeZone: 'Asia/Oral', inside: true },
    ],
    [
      'reports.listReports',
      { goalId: projectId, ...span, timeZone: 'Asia/Oral', inside: true },
    ],
    [
      'reports.listPersonReports',
      { personId: ANNA, ...span, timeZone: 'Asia/Oral' },
    ],
    ['reports.listDaySummaries', { polisId, ...span }],
    ['reports.listWeeks', { polisId, ...span }],
    ['reports.listWeeks', { goalId: projectId, ...span }],
    ['history.getHistory', { objectId: polisId }],
    ['history.getHistory', { objectId: projectId }],
    ...Object.values(ids).flatMap((id): [string, object][] => [
      ['history.getHistory', { objectId: id }],
    ]),
    ...Object.entries(ids).map(([name, id]): [string, object] =>
      name.startsWith('задача')
        ? ['projects.getTask', { taskId: id }]
        : ['projects.getProject', { projectId: id }],
    ),
  ];
  const answers: Record<string, unknown> = {};
  const refused: string[] = [];
  for (const [path, input] of asks) {
    const res = await ask(path, input);
    const name = `${path} ${JSON.stringify(input)}`;
    if (res.ok) answers[name] = res.value;
    else refused.push(`${name}: ${JSON.stringify(res.error)}`);
  }
  check(
    `${place.name}: чтений ${asks.length}, отказов нет`,
    refused.length === 0,
    refused,
  );
  return answers;
};
/** Чем ответы разошлись: путь и оба значения. */
const differ = (one: unknown, two: unknown, at = ''): string[] => {
  if (Object.is(one, two)) return [];
  const isDeep = [one, two].every(
    (it) => typeof it === 'object' && it !== null,
  );
  if (!isDeep)
    return [`${at}: ${JSON.stringify(one)} → ${JSON.stringify(two)}`];
  const [left, right] = [one, two] as Record<string, unknown>[];
  const keys = new Set([
    ...Object.keys(left ?? {}),
    ...Object.keys(right ?? {}),
  ]);
  return [...keys].flatMap((key) =>
    differ(left?.[key], right?.[key], `${at}/${key}`),
  );
};

/** «На мне» соседа: задачи людей на месте, задач агента нет. */
const onMe = async ({ ask, act }: Service) => {
  const mineOf = async (app?: string) => {
    const input = { personId: ANNA, ...(app && { app }) };
    const tasks = value<Errand[]>(await ask('projects.listPersonTasks', input));
    return tasks.map(({ text }) => text).toSorted();
  };
  const mine = await mineOf();
  const right = ['Анне', 'Анне', 'Анне или Олегу', 'Анне или Олегу'];
  check('listPersonTasks: только задачи людей', has(mine, right), mine);
  check('она же с app школы — пусто', has(await mineOf('open-school'), []));
  // Имени listMyTasks в polis нет: это операция школы поверх прошлой.
  const res = await act('projects.listMyTasks', {});
  console.log(
    `      projects.listMyTasks: ${JSON.stringify(res.error).slice(0, 160)}`,
  );
  check(
    'listMyTasks — не наша операция',
    has(res.error, { code: 'OPERATION_NOT_FOUND' }),
  );
};

/** Проверяет, что сосед видит состояния такими, какие они есть. */
const states = async (service: Service, place: Place) => {
  const goals = await goalsOf(service, place);
  const of = (name: string) => goals.find((one) => one.name === name);
  const expected: Record<string, object> = {
    Принятая: { state: 'completed' },
    Ждущая: { state: 'open', step: 'submitted' },
    Возвращённая: {
      state: 'open',
      step: 'started',
      returned: { words: { text: 'Нет примера' } },
    },
    Идущая: { state: 'open', step: 'started' },
    Отменённая: { state: 'stopped', closed: { cancelled: true } },
  };
  for (const [name, part] of Object.entries(expected))
    check(`${place.name}: ${name}`, has(of(name), part), of(name));
  const task = async (name: string) =>
    value(
      await service.ask('projects.getTask', { taskId: place.ids[name] ?? '' }),
    );
  const human = await task('задача человека');
  check(
    `${place.name}: задача человека выполнена`,
    has(human, { closed: { outcome: 'done' } }) ||
      has(human, { state: 'done' }),
    human,
  );
  const agent = await task('задача агента');
  check(
    `${place.name}: у задачи агента людей нет`,
    has(agent, { people: [] }),
    agent,
  );
  type Said = { records: { kind: string; agent?: true; by?: object }[] };
  const { records } = value<Said>(
    await service.ask('history.getHistory', {
      objectId: place.ids.Принятая ?? '',
    }),
  );
  console.log(
    `      история принятой: ${records.map(({ kind }) => kind).join(', ')}`,
  );
  check(
    `${place.name}: в истории — человек`,
    records.length === 6 &&
      records.every(({ by }) => has(by, { personId: ANNA })),
    records,
  );
};

const step = async (
  { say }: Service,
  project: string,
  ...args: string[]
): Promise<string> => {
  const [code, said] = await say(now, project, ...args);
  if (code !== 0) throw new Error(`${args.join(' ')}: ${said}`);
  return /^заведена: ([0-9a-f]{8})$/m.exec(said)?.[1] ?? said;
};
const SENT = ['--ready', 'Собрано', '--where', 'в теге'];

/** Компания с проектом; цели во всех состояниях ведёт агент. */
const fill = async (
  service: Service,
  name: string,
  project: string,
  ownerApp?: string,
) => {
  const about = { name, leaderId: ANNA, basis, ...(ownerApp && { ownerApp }) };
  const { polisId } = value<{ polisId: string }>(
    await service.act('polis.registerPolis', about, ownerApp),
  );
  value(
    await service.act(
      'polis.addParticipant',
      { polisId, personId: OLEG },
      ownerApp,
    ),
  );
  const made = { polisId, name: project, result: 'Работает', managerId: ANNA };
  const { projectId } = value<{ projectId: string }>(
    await service.act('projects.createProject', made, ownerApp),
  );
  const address = `${name}/${project}`;
  const go = (...args: string[]) => step(service, address, ...args);
  const goal = async (title: string) => {
    const no = await go('goal', 'add', title, '--result', 'Готово');
    if (title !== 'Отменённая') await go('goal', 'start', no);
    return no;
  };
  const place: Place = { name, polisId, projectId, ids: {} };

  const taken = await goal('Принятая');
  const mine = await go('task', 'add', 'Шаг агента', '--in', taken);
  await go('task', 'done', mine, '--words', 'Сделал');
  const full = async (title: string) =>
    (await goalsOf(service, place)).find((one) => one.name === title)
      ?.projectId ?? '';
  const errand = {
    ...{ taskId: crypto.randomUUID(), polisId, goalId: await full('Принятая') },
    ...{ text: 'Шаг человека', assigneeId: ANNA },
  };
  value(await service.act('projects.createTask', errand, ownerApp));
  await go(
    'task',
    'done',
    errand.taskId.slice(0, 8),
    '--words',
    'Проверил сам',
  );
  await go('goal', 'submit', taken, ...SENT);
  await go('goal', 'return', taken, '--why', 'Мало');
  await go('goal', 'submit', taken, ...SENT);
  await go('goal', 'accept', taken, '--words', 'Годится');

  // Две открытые — людям: «На мне» у соседа.
  const open = { polisId, text: 'Анне', assigneeId: ANNA };
  value(await service.act('projects.createTask', open, ownerApp));
  const either = { polisId, text: 'Анне или Олегу', personIds: [ANNA, OLEG] };
  value(await service.act('projects.createTask', either, ownerApp));

  await go('goal', 'submit', await goal('Ждущая'), ...SENT);
  const back = await goal('Возвращённая');
  await go('goal', 'submit', back, ...SENT);
  await go('goal', 'return', back, '--why', 'Нет примера');
  const going = await goal('Идущая');
  await go('task', 'add', 'Открытый шаг', '--in', going);
  await go('task', 'add', 'Шаг в проекте');
  await go('goal', 'cancel', await goal('Отменённая'), '--why', 'Не нужна');
  await go('work', 'Собрали выпуск');

  for (const one of await goalsOf(service, place))
    place.ids[one.name] = one.projectId;
  for (const { taskId, text } of await tasksOf(service, place)) {
    if (text === 'Шаг человека') place.ids['задача человека'] = taskId;
    if (text === 'Шаг агента') place.ids['задача агента, закрытая'] = taskId;
    if (text === 'Открытый шаг') place.ids['задача агента'] = taskId;
  }
  places.push(place);
};
const collect = async ({ app }: Service) => {
  const all = await app.runJobs();
  for (const [name, res] of Object.entries(all))
    check(
      `задание ${name}`,
      res === undefined ||
        (res.ok && !(res.value as { failed?: number })?.failed),
      res,
    );
};

/** Издатель молчит — журнал не читается: слушать, пока сервис работает. */
const listen = async () => {
  console.log('вести слышит клиент v0.26.0');
  const heard: { name: string; payload: Record<string, unknown> }[] = [];
  const closedOf = (all: typeof heard) =>
    all.filter(({ name }) => name.endsWith('.nestedClosed')).length;
  for (let tries = 0; tries < 100 && closedOf(heard) < 2; tries += 1) {
    heard.length = 0;
    const page = await feed.from('polis').read(DEV, null);
    if (page.kind !== 'lost')
      heard.push(...page.events.map(({ envelope }) => envelope as never));
    await Bun.sleep(50);
  }
  const { app: context } = testAppContext({ mode: 'test' });
  const events = [...connect.polisEvents.modules]
    .flatMap(({ aggregates }) => aggregates)
    .flatMap(({ events }) => Object.values(events)) as {
    name: string;
    payload: never;
  }[];
  const { safeParse } = await import('valibot');
  const counted: Record<string, number> = {};
  for (const { name, payload } of heard) {
    const event = events.find((one) => one.name === name);
    counted[name] = (counted[name] ?? 0) + 1;
    if (!event || !safeParse(event.payload, payload).success)
      check(`разобрал ${name}`, false, payload);
  }
  console.log(`      ${JSON.stringify(counted)}`);
  const count = (name: string) => counted[`projects.project.${name}`] ?? 0;
  // Приёмка у Анны самой: принимает она же, и весть всё равно идёт хозяину.
  check(
    'сдали четырежды, вернули дважды, закрыли две',
    count('nestedAwaits') === 4 &&
      count('nestedBack') === 2 &&
      count('nestedClosed') === 2,
    heard,
  );
  const alien = await feed.from('polis').read('open-school', null);
  check(
    'чужому вестей нет',
    alien.kind !== 'lost' && alien.events.length === 0,
  );
  const subscriber = new ApiApp<Identified>(context, [
    connect.polis({ url: 'http://127.0.0.1:9', app: DEV }),
    connect.projects({ url: 'http://127.0.0.1:9', app: DEV }),
  ]);
  const reader = new FeedReader({
    ...{ app: DEV, api: subscriber, context, feed },
    publishers: [
      {
        ...connect.polisEvents,
        progress: new JsonFile(join(out, 'feed.json')),
        resync: async () => ({ ok: true, value: undefined }),
      },
    ],
  } as never);
  await reader.catchUp();
  check('читатель вестей прошёл без ошибки', true);
};

try {
  console.log('новый сервис: дела ведёт агент');
  const seen = new Map<string, Record<string, unknown>>();
  await on(now, async (service) => {
    await fill(service, 'gis-expert', 'Разработка open-polis');
    await fill(service, DEV, 'Разработка бота u7-dev', DEV);
    // Первый проход берёт компанию на учёт, второй собирает её день.
    await collect(service);
    clock += 24 * HOUR;
    await collect(service);

    console.log('клиент v0.26.0 у нового сервиса');
    for (const place of places) {
      seen.set(place.name, await readAll(service, place));
      await states(service, place);
    }
    await onMe(service);
    console.log('команда v0.26.0 на ноутбуке у нового сервиса');
    const address = 'gis-expert/Разработка open-polis';
    for (const args of [
      ['projects'],
      ['work', 'Прежней командой'],
      ['trap', 'find', 'ошибка'],
    ]) {
      const [code, said] = await service.say(before, address, ...args);
      check(args.join(' '), code === 0 && !said.includes('ответил'), said);
    }
    await listen();
  });

  console.log('откат: сервис v0.26.0 на тех же данных');
  readable(before, 'readable.sh');
  await on(before, async (service) => {
    check('checkData', (await service.app.checkData()) === 2);
    for (const place of places) {
      const answers = await readAll(service, place);
      const lines = differ(seen.get(place.name), answers);
      console.log(`      ${place.name}: разошлось ${lines.length}`);
      for (const line of lines) console.log(`        ${line.slice(0, 260)}`);
      await states(service, place);
    }
    await onMe(service);
    const [code, said] = await service.say(
      now,
      'gis-expert/Разработка open-polis',
      'deeds',
    );
    check(
      'новая команда у прежнего сервиса отказывает словами',
      code === 1,
      said,
    );
    console.log(`      ${said}`);

    for (const { name, ids } of places) {
      const ownerApp = name === DEV ? DEV : 'cli';
      const act = (path: string, input: object) =>
        service.act(path, input, ownerApp);
      const words = { words: 'Принимаю', basis: 'own' };
      const waiting = { projectId: ids.Ждущая };
      const took = await act('projects.acceptGoal', { ...waiting, ...words });
      check(`${name}: человек принял ждущую`, took.ok, took);
      const again = {
        projectId: ids.Возвращённая,
        ready: 'Дополнил',
        where: 'там же',
      };
      const sent = await act('projects.submitGoal', again);
      check(`${name}: человек сдал возвращённую`, sent.ok, sent);
      const closed = await act('projects.completeTask', {
        taskId: ids['задача агента'],
      });
      check(`${name}: организатор закрыл задачу агента`, closed.ok, closed);
    }
  });

  console.log('неделю собирают обе версии на одних данных');
  // Полдень понедельника: неделя с делами агента кончилась.
  clock = Date.UTC(2027, 0, 18, 7);
  const twin = join(out, 'twin');
  cpSync(dir, twin, { recursive: true });
  const gathered: Record<string, unknown>[] = [];
  for (const [kit, at] of [
    [before, dir],
    [now, twin],
  ] as const)
    await on(
      kit,
      async (service) => {
        await collect(service);
        const got: Record<string, unknown> = {};
        for (const { name, polisId, projectId, ids } of places)
          for (const [what, input] of [
            ['полис', { polisId }],
            ['проект', { goalId: projectId }],
            ['цель', { goalId: ids.Принятая }],
          ] as const)
            for (const uc of ['listWeeks', 'listDaySummaries'])
              got[`${name}, ${what}, ${uc}`] = value(
                await service.ask(`reports.${uc}`, { ...input, ...span }),
              );
        // Что вошло в итог дня цели: слова обеих задач, агента и человека.
        type Day = { summaries: { id: string; day: string }[] };
        const goalId = places[0]?.ids.Принятая ?? '';
        const days = { goalId, ...span };
        const { summaries } = value<Day>(
          await service.act('reports.listDaySummaries', days),
        );
        const [first] = summaries;
        const { entered } = value<{ entered: { words: { text: string } }[] }>(
          await service.act('reports.listSummaryEntries', {
            summaryId: first?.id ?? '',
          }),
        );
        got.entered = entered.map(({ words }) => words.text).toSorted();
        gathered.push(got);
      },
      at,
    );
  const [byOld, byNew] = gathered.map((got) =>
    JSON.parse(
      JSON.stringify(got, (key, it) =>
        /^(id|.*Id)$/.test(key) ? undefined : it,
      ),
    ),
  );
  const apart = differ(byOld, byNew);
  check(`недели и дни совпали`, apart.length === 0, apart);
  check(
    'в итоге дня цели — задача агента и задача человека',
    has(byNew.entered, ['Проверил сам', 'Сделал']),
    byNew.entered,
  );
  const { weeks } = byNew['gis-expert, цель, listWeeks'];
  check('неделя цели собрана', weeks[0]?.reports.length === 1, weeks);
  console.log(`      ${JSON.stringify(weeks[0]?.reports)}`.slice(0, 400));

  console.log('снова новый сервис');
  readable(now, 'readable-now.sh');
  await on(now, async (service) => {
    for (const place of places) {
      const answers = await readAll(service, place);
      type Said = { records: { kind: string; agent?: true }[] };
      const marks = async (id: string | undefined) => {
        const res = await service.act('history.getHistory', { objectId: id });
        return value<Said>(res).records.map(({ kind, agent }) =>
          agent ? `${kind}*` : kind,
        );
      };
      void answers;
      for (const name of [
        'Принятая',
        'Ждущая',
        'задача человека',
        'задача агента',
      ])
        console.log(
          `      ${place.name}, ${name}: ${(await marks(place.ids[name])).join(', ')}`,
        );
      const taken = await marks(place.ids.Принятая);
      check(
        `${place.name}: отметки целы`,
        taken.every((kind) => kind.endsWith('*')),
      );
      const waiting = await marks(place.ids.Ждущая);
      check(
        `${place.name}: сделанное человеком при откате — без отметки`,
        waiting.filter((kind) => !kind.endsWith('*')).length === 1,
      );
      const project =
        place.name === DEV ? 'Разработка бота u7-dev' : 'Разработка open-polis';
      const address = `${place.name}/${project}`;
      const no = (place.ids.Возвращённая ?? '').slice(0, 8);
      await step(
        service,
        address,
        'goal',
        'accept',
        no,
        '--words',
        'Теперь годится',
      );
      const going = (place.ids.Идущая ?? '').slice(0, 8);
      await step(service, address, 'goal', 'submit', going, ...SENT);
      check(`${place.name}: агент ведёт дальше`, true);
    }
    clock += 24 * HOUR;
    await collect(service);
  });
} finally {
  await bus.stop(true);
  await model.stop(true);
}
console.log(failed === 0 ? 'всё сошлось' : `не сошлось: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
