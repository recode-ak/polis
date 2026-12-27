import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
  spyOn,
} from 'bun:test';
import { existsSync } from 'node:fs';
import { EventFile } from '@polis/be-app';
import {
  type Caller,
  type Identified,
  SystemCaller,
  Trace,
  UserCaller,
} from 'dmg-core';
import { FeedEndpoint, MemoryFeed } from 'dmg-core/app';
import { SqliteStore } from 'dmg-core/app/sqlite';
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

// Вести соседям — приложение целиком: файл исходящих, отправитель, шина по
// HTTP. Каждый шаг — новое приложение, как новый процесс.

const dir = useTempDir('app-notices-');
const [LEADER, VERA] = [testUuid('nurbolat'), testUuid('vera')];
const [SCHOOL, DEV] = ['open-school', 'u7-dev'];
const TASK = testUuid('task');
const people = [LEADER, VERA].map((uuid, at) =>
  person({ uuid, name: `Человек ${at}`, telegramId: 1001 + at }),
);
const user = new UserCaller<Identified>({ uuid: LEADER });
const alone = new SystemCaller<Identified>({
  ...{ module: 'groups', kind: 'job', name: 'sync' },
});

let feed: MemoryFeed;
let bus: ReturnType<typeof Bun.serve>;
let feedUrl: string;
beforeEach(() => {
  feed = new MemoryFeed({ clock: Date.now });
  const { handle } = new FeedEndpoint({ feed, logger: new MemoryLogger() });
  bus = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: handle });
  feedUrl = `http://127.0.0.1:${bus.port}`;
});
afterEach(() => {
  jest.restoreAllMocks();
  return bus.stop(true);
});

const open = (
  url: string | undefined = feedUrl,
  reactions = new AwaitingBus(),
  logger = new MemoryLogger(),
) =>
  new App(
    {
      ...{ mode: 'test', dataDir: dir().path, users: { people } },
      ...(url && { feedUrl: url }),
    },
    { bus: reactions, logger },
  );
const act = async (
  app: App,
  path: string,
  input: object,
  by: Caller<Identified> = user,
  name = SCHOOL,
) => {
  const [module = '', uc = ''] = path.split('.');
  const channel = { name };
  const trace = Trace.fromRequest({ requestId: crypto.randomUUID(), channel });
  return expectOk(await app.dispatchByName(module, { uc, input }, by, trace));
};

const basis = 'так решили';
/** Полис школы и её задача в нём. */
const opened = async (app: App) => {
  const about = { name: 'Школа', leaderId: LEADER, basis, ownerApp: SCHOOL };
  const made = await act(app, 'polis.registerPolis', about);
  const { polisId } = made as { polisId: string };
  const review = { kind: 'review', key: 'k1', refs: {}, text: 'Заявка' };
  const input = { ...review, polisId, personIds: [VERA] };
  const task = await act(app, 'projects.openAppTask', input, alone);
  return { polisId, ...(task as { taskId: string }) };
};

type Notice = { readonly name: string; readonly payload: object };
/** Что приложению отдаёт шина с самого начала. */
const heardBy = async (app: string) => {
  const page = await feed.from('polis').read(app, null);
  if (page.kind === 'lost') throw new Error('журнал потерян');
  return page.events.map(({ envelope }) => envelope as Notice);
};
/** Дождаться, пока приложение услышит столько. */
const waitFor = async (app: string, count: number) => {
  for (let tries = 0; tries < 200; tries += 1) {
    const heard = await heardBy(app).catch(() => []);
    if (heard.length >= count) return heard;
    await Bun.sleep(50);
  }
  throw new Error(`${app} не услышал ${count}`);
};

describe('App: вести соседям', () => {
  it('два хозяина: каждый слышит о своём полисе и не слышит о чужом', async () => {
    const polisOf: Record<string, string> = {};
    for (const ownerApp of [SCHOOL, DEV]) {
      const about = { name: ownerApp, leaderId: LEADER, basis, ownerApp };
      const made = await act(open(), 'polis.registerPolis', about);
      const { polisId } = made as { polisId: string };
      polisOf[ownerApp] = polisId;
      const taskId = crypto.randomUUID();
      const errand = {
        taskId,
        polisId,
        text: 'Позвонить',
        personIds: [LEADER],
      };
      await act(open(), 'projects.createTask', errand, user, ownerApp);
      await act(open(), 'projects.completeTask', { taskId }, user, ownerApp);
    }
    const stop = open().startSending();
    try {
      for (const app of [SCHOOL, DEV]) {
        const heard = await waitFor(app, 1);
        const payload = { app, polisId: polisOf[app] };
        expect(heard).toMatchObject([
          { name: 'projects.task.settled', payload },
        ]);
      }
    } finally {
      await stop?.();
    }
  });

  it('записала одна сборка, отнесла другая: слышит только адресат', async () => {
    const { polisId, taskId } = await opened(open());
    const stop = open().startSending();
    try {
      const heard = await waitFor(SCHOOL, 1);
      const about = { app: SCHOOL, taskId, polisId, personId: VERA };
      expect(heard).toMatchObject([
        {
          name: 'projects.task.opened',
          payload: { ...about, kind: 'review', key: 'k1', refs: {} },
        },
      ]);
      expect(JSON.stringify(heard)).not.toContain('Заявка');
      expect(await heardBy(DEV)).toEqual([]);
    } finally {
      await stop?.();
    }
  });

  it('шина лежала — дошло потом, по разу', async () => {
    const { port } = bus;
    await bus.stop(true);
    const { polisId } = await opened(open());
    const errand = { taskId: TASK, polisId, text: 'Позвонить' };
    await act(open(), 'projects.createTask', {
      ...errand,
      personIds: [LEADER],
    });
    await act(open(), 'projects.completeTask', { taskId: TASK });
    const { handle } = new FeedEndpoint({ feed, logger: new MemoryLogger() });
    bus = Bun.serve({ hostname: '127.0.0.1', port, fetch: handle });
    const stop = open().startSending();
    try {
      const heard = await waitFor(SCHOOL, 2);
      expect(heard.map(({ name }) => name)).toEqual([
        'projects.task.opened',
        'projects.task.settled',
      ]);
    } finally {
      await stop?.();
    }
  });

  it('вестей нет ни в прошлом, ни у реакций, ни в «Истории»', async () => {
    const reactions = new AwaitingBus();
    const seen: string[] = [];
    const publish = reactions.publish.bind(reactions);
    reactions.publish = (envelope) => {
      seen.push(envelope.name);
      return publish(envelope);
    };
    const { taskId } = await opened(open(feedUrl, reactions));
    const names = ['polis.polis.registered', 'projects.task.appOpened'];
    expect(seen).toEqual(names);
    const rows = await Bun.file(dir().file('events.json')).json();
    expect(rows.map(({ event }: { event: string }) => event)).toEqual(names);
    const past = await act(open(), 'history.getHistory', { objectId: taskId });
    expect((past as { records: object[] }).records).toHaveLength(1);
  });

  it('адреса нет — файла исходящих нет, отправлять нечем, операции работают', async () => {
    const app = open('');
    await opened(app);
    expect(app.startSending()).toBeUndefined();
    expect(existsSync(dir().file('outgoing.db'))).toBe(false);

    // Адрес появился: о прежнем молчит.
    const stop = open().startSending();
    try {
      await Bun.sleep(300);
      expect(await heardBy(SCHOOL)).toEqual([]);
    } finally {
      await stop?.();
    }
  });

  it('пропадут ли вести операции: только без адреса и только у той, у которой они есть', () => {
    const lost = (app: App, uc: string) => app.losesNotices('projects', uc);
    expect(lost(open(''), 'completeTask')).toBe(true);
    for (const uc of ['takeTask', 'getTask', 'missing']) {
      expect(lost(open(''), uc)).toBe(false);
    }
    expect(lost(open(), 'completeTask')).toBe(false);
  });

  it('сверка: история не записалась — ошибка и вестей нет; не записались вести — успех и строка в логе', async () => {
    const { polisId } = await opened(open());
    const logger = new MemoryLogger();
    const app = open(feedUrl, new AwaitingBus(), logger);
    const row = { key: 'k2', refs: {}, text: 'Заявка' };
    const sync = (kind: string) =>
      app.dispatchByName(
        'projects',
        {
          uc: 'syncAppTasks',
          input: { kind, items: [{ ...row, polisId, personIds: [VERA] }] },
        },
        alone,
        Trace.fromRequest({
          requestId: crypto.randomUUID(),
          channel: { name: SCHOOL },
        }),
      );
    const commit = spyOn(SqliteStore.prototype, 'commit');
    const full = new Error('диск полон');
    spyOn(EventFile.prototype, 'put').mockRejectedValueOnce(full);
    expectErr(await sync('one'), 'SERVER_INTERNAL');
    expect(commit).not.toHaveBeenCalled();

    commit.mockRejectedValueOnce(full);
    const res = expectOk(await sync('two'));
    expect(res).toEqual({ opened: 1, closed: 0, refused: [] });
    expect(logger.records.at(-1)).toMatchObject({
      level: 'error',
      message: 'Исходящие не записаны: события не уйдут шине',
    });
  });
});
