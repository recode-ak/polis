import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
  spyOn,
} from 'bun:test';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { App } from '@polis/assembly';
import { AcceptSessionPartUcDef } from '@polis/domain/artifacts/contract';
import { UserCaller } from 'dmg-core';
import { InProcReplayStore, Trace } from 'dmg-core/app';
import {
  expectOk,
  MemoryLogger,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person, type UsersSource } from 'open-users/connect';
import { IntakeKeys } from './intake-keys';
import { IntakeServer } from './intake-server';

// Приём на настоящем HTTP и настоящем приложении. Процесс, сигналы и отказ
// запуска — main.test.ts. Всё в сессиях выдумано.

const [ANN, OLEG, STRANGER] = ['ann', 'oleg', 'stranger'].map(testUuid);
const [ANN_KEY, OLEG_KEY, STRANGER_KEY] = ['a', 'o', 's'].map((x) =>
  x.repeat(43),
);
const people = [
  person({ uuid: ANN ?? '', name: 'Анна', telegramId: 1 }),
  person({ uuid: OLEG ?? '', name: 'Олег', telegramId: 2 }),
];
const MB = 1024 * 1024;
/** Приметное: не должно остаться нигде. */
const WORDS = 'приметное-слово-8c2';

const dir = useTempDir('intake-');
let logger: MemoryLogger;
let app: App;
let server: IntakeServer;

/** `leads` — кому из ключей вести дела. */
function start(users: UsersSource = { people }, leads = ANN_KEY) {
  const env = { mode: 'test' as const, dataDir: dir().path, users };
  app = new App(env, { logger });
  const keys = IntakeKeys.parse(
    `${ANN_KEY}:${ANN},${OLEG_KEY}:${OLEG},${STRANGER_KEY}:${STRANGER}`,
    leads,
  );
  server = IntakeServer.start(app, { port: 0, keys }, logger);
}
beforeEach(() => {
  logger = new MemoryLogger();
  start();
});
afterEach(async () => {
  jest.restoreAllMocks();
  await server.stop();
});

let rows = 0;
const human = (content: string) =>
  `${JSON.stringify({
    uuid: `строка-${rows++}`,
    timestamp: new Date(Date.UTC(2027, 0, 11, 9)).toISOString(),
    cwd: '/w/polis',
    type: 'user',
    origin: { kind: 'human' },
    message: { content },
  })}\n`;
const part = (over: object = {}) => ({
  agent: 'claude-code',
  session: 's-1',
  file: 's-1.jsonl',
  from: 0,
  // Вторая реплика закрывает первый ход: принятое уже не с нуля.
  text: human('раз') + human('два'),
  projects: [{ dir: '/w/polis', project: 'u7/polis' }],
  ...over,
});

const gzip = (body: string) => Bun.gzipSync(Buffer.from(body));

type Sent = { key?: string; path?: string; init?: RequestInit };
/** Тело как есть; ответ — статус и текст. */
async function post(
  body: Uint8Array<ArrayBuffer> | ReadableStream,
  { key = ANN_KEY, ...sent }: Sent = {},
) {
  const res = await fetch(`${server.url}${sent.path ?? '/session-parts'}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}` },
    body,
    ...sent.init,
  });
  return { status: res.status, said: await res.text() };
}
async function send(over: object = {}, sent: Sent = {}) {
  const { status, said } = await post(gzip(JSON.stringify(part(over))), sent);
  return { status, ...JSON.parse(said) };
}

/** Каталог данных целиком и лог. */
const leftovers = () => {
  const entries = readdirSync(dir().path, {
    recursive: true,
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8'))
    .concat(JSON.stringify(logger.records))
    .join('\n');
};

describe('часть по ключу', () => {
  it('взята, в ответе отметки; с того же байта ещё раз — верные отметки в отказе', async () => {
    const text = human('раз') + human('два');
    const next = Buffer.byteLength(text);

    const taken = await send({ text });
    expect(taken).toMatchObject({ status: 200, ok: true, value: { next } });
    const { kept } = taken.value;
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(next);

    expect(await send({ text })).toEqual({
      status: 409,
      ok: false,
      error: {
        code: 'SESSION_WRONG_FROM',
        kind: 'conflict',
        payload: { kept, next },
      },
    });
    const more = { from: next, text: human('три') };
    expect(await send(more)).toMatchObject({ status: 200 });
  });

  it('человек — из ключа: та же сессия у другого своя, заголовок и поле его не меняют', async () => {
    expect(await send()).toMatchObject({ status: 200 });
    // Для Анны это уже не начало, для Олега — начало.
    const asOleg = new UserCaller({ uuid: OLEG ?? '' }).toJSON();
    const headers = {
      authorization: `Bearer ${ANN_KEY}`,
      'dmg-caller': encodeURIComponent(JSON.stringify(asOleg)),
    };
    const disguised = await send({}, { init: { headers } });
    expect(disguised.error.code).toBe('SESSION_WRONG_FROM');
    expect(await send({ personId: OLEG })).toMatchObject({ status: 422 });

    expect(await send({}, { key: OLEG_KEY })).toMatchObject({ status: 200 });
  });

  it('восемь мегабайт, которые в JSON вдвое больше, — проходят', async () => {
    const text = `${'"'.repeat(8 * MB - 1)}\n`;

    const taken = await send({ text });

    expect(taken).toMatchObject({ status: 200, value: { next: 8 * MB } });
  });

  it('команда не остаётся в памяти отсева повторов', async () => {
    const claim = spyOn(InProcReplayStore.prototype, 'claim');
    const id = crypto.randomUUID();
    const trace = Trace.fromRequest({ requestId: id });
    const headers = {
      authorization: `Bearer ${ANN_KEY}`,
      'dmg-trace': encodeURIComponent(JSON.stringify(trace.toJSON())),
      'x-request-id': id,
    };

    expect(await send({}, { init: { headers } })).toMatchObject({
      status: 200,
    });
    expect(claim).not.toHaveBeenCalled();

    // Проба видит то, что должна: со следом клиента отсев зван.
    const command = { uc: AcceptSessionPartUcDef.name, input: part() };
    const ann = new UserCaller({ uuid: ANN ?? '' });
    await app.dispatchByName('artifacts', command, ann, trace);
    expect(claim).toHaveBeenCalledTimes(1);
  });
});

/** Команда Анны помимо приёма. */
const act = async (module: string, uc: string, input: object) => {
  const ann = new UserCaller({ uuid: ANN ?? '' });
  const command = { uc, input };
  const res = await app.dispatchByName(module, command, ann, testTrace());
  return expectOk(res) as Record<string, string>;
};

describe('открытые проекты по ключу', () => {
  const ask = async (key?: string) => {
    const headers = key ? { authorization: `Bearer ${key}` } : undefined;
    const res = await fetch(`${server.url}/projects`, { headers });
    return { status: res.status, said: await res.text() };
  };
  it('ответ операции: имя — любому, у кого ключ', async () => {
    const { polisId } = await act('polis', 'registerPolis', {
      name: 'u7',
      leaderId: ANN,
      basis: 'так решили',
    });
    const plan = { polisId, name: 'завод', result: 'Есть', managerId: ANN };
    const { projectId } = await act('projects', 'createProject', plan);

    const { status, said } = await ask(OLEG_KEY);

    expect(status).toBe(200);
    // Клиент прежних выпусков ждёт стадии: ему — пустой список.
    const value = [{ projectId, address: 'u7/завод', stages: [] }];
    expect(JSON.parse(said)).toEqual({ ok: true, value });
  });

  it('без ключа и с чужим — 401 без слов; человека нет в людях — UNAUTHORIZED', async () => {
    for (const key of [undefined, 'x'.repeat(43)]) {
      expect(await ask(key)).toEqual({ status: 401, said: 'ключ неизвестен' });
    }
    const { status, said } = await ask(STRANGER_KEY);
    expect([status, JSON.parse(said).error.code]).toEqual([
      401,
      'UNAUTHORIZED',
    ]);
  });
});

describe('ловушки по ключу', () => {
  const ask = async (action: string, input: object, key?: string) => {
    const body = gzip(JSON.stringify(input));
    const sent = { path: `/traps/${action}`, ...(key && { key }) };
    const { status, said } = await post(body, sent);
    return { status, ...JSON.parse(said) };
  };
  const text = 'bash: bun: command not found';
  const TRAP = { title: 'bun по ssh', cause: 'PATH', fix: 'полный путь' };

  it('записал один — нашёл, открыл, поправил и убрал другой', async () => {
    const said = { ...TRAP, symptoms: [text] };
    const recorded = await ask('record', said);
    expect(recorded).toMatchObject({ status: 200, value: { cut: [] } });
    const { no } = recorded.value;

    const { title, fix } = TRAP;
    const found = { status: 200, ok: true, value: [{ no, title, fix }] };
    expect(await ask('find', { text }, OLEG_KEY)).toEqual(found);
    const similar = await ask('record', said, OLEG_KEY);
    expect(similar).toMatchObject({
      status: 409,
      error: { code: 'TRAP_SIMILAR', payload: { similar: found.value } },
    });

    await ask('edit', { no, fix: 'export PATH' }, OLEG_KEY);
    expect(await ask('open', { no })).toMatchObject({
      value: { fix: 'export PATH', recorded: { by: { name: 'Анна' } } },
    });
    await ask('outdate', { no, why: 'починили' }, OLEG_KEY);
    expect(await ask('find', { text })).toMatchObject({ value: [] });
  });

  it('номера нет — 404 с кодом: от «нет такого адреса» отличим', async () => {
    const lost = await ask('open', { no: 'K-20261229-0000' });
    expect(lost).toMatchObject({
      status: 404,
      error: { code: 'TRAP_NOT_FOUND' },
    });
  });

  it('слов нет ни в журнале, ни в логе, когда вход негоден', async () => {
    const said = { ...TRAP, symptoms: [], fix: WORDS };
    expect(await ask('record', said)).toMatchObject({ status: 422 });
    expect(leftovers()).toContain('recordTrap');
    expect(leftovers()).not.toContain(WORDS);
  });
});

describe('дела по ключу', () => {
  let polisId: string;
  let projectId: string;
  beforeEach(async () => {
    const about = { name: 'u7', leaderId: ANN, basis: 'так решили' };
    ({ polisId = '' } = await act('polis', 'registerPolis', about));
    const plan = { polisId, name: 'завод', result: 'Есть', managerId: ANN };
    ({ projectId = '' } = await act('projects', 'createProject', plan));
  });
  const ask = async (what: string, input: object, key = ANN_KEY) => {
    const body = gzip(JSON.stringify(input));
    const { status, said } = await post(body, { key, path: `/deeds/${what}` });
    return { status, said };
  };
  const add = (key?: string, extra: object = {}) => {
    const input = { goalId: projectId, name: 'Цех', result: 'Есть', ...extra };
    return ask('goal/add', input, key);
  };
  const LEAD = [
    ...['add', 'start', 'change', 'submit', 'cancel', 'accept', 'return'].map(
      (word) => `goal/${word}`,
    ),
    ...['add', 'change', 'done', 'cancel'].map((word) => `task/${word}`),
  ];
  const LOOK = ['project', 'projects', 'goals', 'tasks'];
  const denied = { status: 403, said: 'этому ключу дела вести не дали' };

  it('что записал агент, говорит адрес: тело отметку не ставит, не снимает и человека не меняет', async () => {
    const goalId = testUuid('goal');
    expect((await add(ANN_KEY, { projectId: goalId })).status).toBe(200);
    for (const field of ['agent', 'channel', 'by']) {
      const more = { projectId: goalId, [field]: OLEG };
      await ask('goal/start', more);
    }
    await ask('goal/start', { projectId: goalId });
    const { records } = await act('history', 'getHistory', {
      objectId: goalId,
    });
    const mark = { by: { personId: ANN }, agent: true };
    expect(records as unknown).toMatchObject([
      { kind: 'created', ...mark },
      { kind: 'goalStarted', ...mark },
    ]);
  });

  it('ключу без права — 403 на каждую запись, до тела; чтения и прочее работают', async () => {
    for (const what of LEAD) {
      const path = `/deeds/${what}`;
      const said = await post(Buffer.from('не gzip'), { key: OLEG_KEY, path });
      expect([what, said]).toEqual([what, denied]);
    }
    for (const what of LOOK) {
      const { status } = await ask(what, { polisId, projectId }, OLEG_KEY);
      expect([what, status]).not.toEqual([what, 403]);
    }
    expect((await ask('goals', { polisId }, OLEG_KEY)).status).toBe(200);
    expect(await send({}, { key: OLEG_KEY })).toMatchObject({ status: 200 });
  });

  it('с правом каждая запись доходит до операции', async () => {
    for (const what of LEAD) {
      const { status, said } = await ask(what, {});
      expect([what, status]).toEqual([what, 422]);
      expect(said).toContain('INPUT_VALIDATION');
    }
  });

  it('INTAKE_DEED_KEYS не задан — дел не ведёт никто', async () => {
    await server.stop();
    start(undefined, '');
    expect(await add()).toEqual(denied);
    expect((await ask('goals', { polisId })).status).toBe(200);
  });
});

describe('отказ до тела', () => {
  /** Заголовки обещают тело, но его нет: ответ — значит, не ждали. */
  const promised = (request: string, headers: string[]) =>
    new Promise<string>((resolve, reject) => {
      const { port } = new URL(server.url);
      const socket = connect(Number(port), '127.0.0.1', () =>
        socket.write([request, 'Host: x', ...headers, '', ''].join('\r\n')),
      );
      socket.on('data', (data) => {
        socket.destroy();
        resolve(data.toString().split('\r\n')[0] ?? '');
      });
      socket.on('error', reject);
      socket.on('close', () => reject(new Error('закрыто без ответа')));
    });
  const SIZE = `Content-Length: ${10 * MB}`;

  it('негодный Host без ключа — 404, а не страница разработчика с путями и кодом', async () => {
    const said = await new Promise<string>((resolve, reject) => {
      let text = '';
      const { port } = new URL(server.url);
      const request = 'POST /session-parts HTTP/1.1\r\nHost: [';
      const socket = connect(Number(port), '127.0.0.1', () =>
        socket.write(
          `${request}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
        ),
      );
      socket.on('data', (data) => {
        text += data;
      });
      socket.on('error', reject);
      socket.on('close', () => resolve(text));
    });

    expect(said).toStartWith('HTTP/1.1 404 ');
    expect(said).toEndWith('нет такого адреса');
  });

  it.each([
    ['ключа нет', []],
    ['чужой ключ', [`Authorization: Bearer ${'x'.repeat(43)}`]],
    ['свой с хвостом', [`Authorization: Bearer ${ANN_KEY}a`]],
    ['не Bearer', [`Authorization: ${ANN_KEY}`]],
  ])('%s — 401, в логе причина без ключа', async (_, headers) => {
    const line = await promised('POST /session-parts HTTP/1.1', [
      SIZE,
      ...headers,
    ]);

    expect(line).toBe('HTTP/1.1 401 Unauthorized');
    expect(logger.records).toEqual([
      {
        level: 'warn',
        source: 'intake',
        message: 'Отказ 401: ключ неизвестен',
      },
    ]);
  });

  it('другой путь или метод — 404 и с верным ключом', async () => {
    const auth = `Authorization: Bearer ${ANN_KEY}`;
    for (const request of [
      'GET /session-parts',
      'POST /projects',
      'GET /projects/',
      'PUT /session-parts',
      'POST /',
      'POST /session-parts/',
      'POST /session-parts/x',
      'GET /health',
      'POST /api/polis',
      'POST /api/artifacts',
      'GET /traps/find',
      'POST /traps',
      'POST /traps/recordTrap',
    ]) {
      const line = await promised(`${request} HTTP/1.1`, [SIZE, auth]);
      expect([request, line]).toEqual([request, 'HTTP/1.1 404 Not Found']);
    }
  });

  it('обещано больше предела — 413', async () => {
    const line = await promised('POST /session-parts HTTP/1.1', [
      `Authorization: Bearer ${ANN_KEY}`,
      `Content-Length: ${20 * MB + 1}`,
    ]);

    expect(line).toStartWith('HTTP/1.1 413');
  });
});

describe('негодное тело', () => {
  it('распакованное ровно до предела — взято, на байт больше — 413, хотя сжатое мало', async () => {
    const json = JSON.stringify(part());
    const padded = json + ' '.repeat(20 * MB - Buffer.byteLength(json));
    const body = gzip(`${padded} `);
    expect(body.length).toBeLessThan(MB);

    expect((await post(gzip(padded))).status).toBe(200);
    expect(await post(body)).toEqual({ status: 413, said: 'больше предела' });
    expect(logger.records.map(({ message }) => message)).toEqual([
      'Отказ 413: больше предела',
    ]);
  });

  it('частями, без обещанного размера, — тоже 413', async () => {
    const chunk = new Uint8Array(MB);
    let left = 22;
    const body = new ReadableStream({
      pull(stream) {
        if (left-- > 0) stream.enqueue(chunk);
        else stream.close();
      },
    });

    expect((await post(body)).status).toBe(413);
  });

  it.each([
    ['не gzip', Buffer.from(WORDS)],
    ['gzip оборван', gzip(WORDS.repeat(9)).slice(0, 40)],
    ['не JSON', gzip(`{"text": ${WORDS}`)],
    ['пусто', new Uint8Array()],
  ])('%s — 400', async (_, body) => {
    expect(await post(body)).toEqual({
      status: 400,
      said: 'не gzip или не JSON',
    });
    expect(leftovers()).toContain('Отказ 400: не gzip или не JSON');
    expect(leftovers()).not.toContain(WORDS);
  });

  it.each([
    ['не объект', JSON.stringify(WORDS)],
    ['поле не того типа', JSON.stringify(part({ text: { [WORDS]: 1 } }))],
    ['имя с каталогом', JSON.stringify(part({ file: `/w/${WORDS}` }))],
    ['каталог не полный', JSON.stringify(part({ projects: [{ dir: WORDS }] }))],
    ['незнакомое поле', JSON.stringify(part({ path: `/w/${WORDS}` }))],
  ])(
    '%s — 422, слов нет ни в ответе, ни в журнале, ни в логе',
    async (_, body) => {
      const { status, said } = await post(gzip(body));

      expect(status).toBe(422);
      expect(JSON.parse(said).error.code).toBe('INPUT_VALIDATION');
      expect(leftovers()).toContain('acceptSessionPart');
      expect(said + leftovers()).not.toContain(WORDS);
    },
  );

  it('взятая и отказанная часть: ключа, слов и адресов нет нигде', async () => {
    const text = human(WORDS) + human(WORDS);
    const projects = [{ dir: `/w/${WORDS}`, project: 'u7/завод' }];
    const taken = await post(gzip(JSON.stringify(part({ text, projects }))));
    const again = await post(gzip(JSON.stringify(part({ text, projects }))));

    expect([taken.status, again.status]).toEqual([200, 409]);
    const places = taken.said + again.said + leftovers();
    expect(places).toContain('SESSION_WRONG_FROM');
    expect(places).not.toContain(WORDS);
    expect(places).not.toContain(ANN_KEY);
  });
});

describe('ключ верен, а принять нельзя', () => {
  it('человека нет в людях — UNAUTHORIZED', async () => {
    expect(await send({}, { key: STRANGER_KEY })).toMatchObject({
      status: 401,
      error: { code: 'UNAUTHORIZED' },
    });
  });

  it('сервис людей молчит — SERVICE_UNAVAILABLE', async () => {
    const closed = Bun.serve({ port: 0, fetch: () => new Response() });
    const url = `http://127.0.0.1:${closed.port}`;
    await closed.stop(true);
    await server.stop();
    start({ url, app: 'polis' });

    expect(await send()).toMatchObject({
      status: 500,
      error: { code: 'SERVICE_UNAVAILABLE' },
    });
  });

  it('данные заняты — DATA_BUSY и строка в логе', async () => {
    const { Database } = await import('bun:sqlite');
    const lock = new Database(dir().file('.lock'), { create: true });
    lock.run('BEGIN EXCLUSIVE');
    // Десять секунд ожидания — двумя попытками.
    let now = 0;
    spyOn(performance, 'now').mockImplementation(() => {
      now += 6000;
      return now;
    });

    expect(await send()).toMatchObject({
      status: 409,
      error: { code: 'DATA_BUSY' },
    });
    lock.close();
    expect(logger.records).toMatchObject([
      { level: 'warn', source: 'artifacts.acceptSessionPart' },
    ]);
  });

  it('исключение — SERVER_INTERNAL, причина в логе', async () => {
    rmSync(dir().file('.lock'), { force: true });
    mkdirSync(dir().file('.lock'));

    expect(await send({ text: human(WORDS) })).toEqual({
      status: 500,
      ok: false,
      error: { code: 'SERVER_INTERNAL', kind: 'internal' },
    });
    expect(leftovers()).toContain('Каталог данных не занять');
    expect(leftovers()).not.toContain(WORDS);
  });
});

it('слушает 127.0.0.1 и ни один другой адрес машины', async () => {
  const { port } = new URL(server.url);
  const others = Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter(({ family, internal }) => family === 'IPv4' && !internal)
    .map(({ address }) => address);

  expect(server.url).toBe(`http://127.0.0.1:${port}`);
  expect((await fetch(server.url)).status).toBe(404);
  for (const address of ['127.0.0.2', ...others]) {
    const signal = AbortSignal.timeout(2000);
    const asked = fetch(`http://${address}:${port}/`, { signal });
    await expect(asked).rejects.toThrow();
  }
});
