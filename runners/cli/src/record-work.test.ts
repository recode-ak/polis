import { Database } from 'bun:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { join } from 'node:path';
import { App } from '@polis/assembly';
import { MemoryLogger, testUuid, useTempDir } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { RunnerCli } from './runner-cli';

// Приёмка Ф1б целиком: файл сессии → `call` → `jobs` → `labor.listWork`.
// Модель — сервер этого теста; всё в файле и в ответах выдумано.

const ANN = testUuid('ann');
const MINUTE = 60_000;
const NOW = Date.UTC(2027, 0, 11, 9);
const START = NOW - 60 * MINUTE;

const TOKEN = `ghp_${'q7W8'.repeat(9)}`;
const OUTPUT = 'вывод-инструмента-7c1';
const ALIEN = 'слова-чужого-проекта-3b5';
const KEY = 'key-that-nobody-prints';
const BODY = 'тело-отказа-модели-5a2';
/** Чего не должно остаться нигде. */
const FORBIDDEN = [TOKEN, OUTPUT, ALIEN, 'alien-shop', KEY, BODY];
/** Слова своих проектов: лежат в базе, но не в журнале и не в логе. */
const OURS = 'починил-вход-на-главной-8d4';
/** Четыре поля ответа модели — у каждого своё приметное слово. */
const TOPIC = 'вход-на-сайт-4a1';
const PHRASE = 'войти-снова-можно-6e9';
const BLOCKER = 'ждём-поддомен-9c3';
const DETAILS = 'искали-причину-2f8';

const dir = useTempDir('record-work-');
let logger: MemoryLogger;
let now: number;
let polis: string;
let school: string;

type Asked = { path: string; auth: string | null; body: string };
/** Модель: что ей прислали и чем она отвечает. */
class ModelServer {
  readonly asked: Asked[] = [];
  answer: (body: string) => Response | Promise<Response> = (body) =>
    ModelServer.says({
      topic: body.includes('Проект: school') ? 'Меню' : TOPIC,
      phrase: PHRASE,
      blocker: BLOCKER,
      details: DETAILS,
    });
  private readonly server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      const body = await request.text();
      const { pathname: path } = new URL(request.url);
      const auth = request.headers.get('authorization');
      this.asked.push({ path, auth, body });
      return this.answer(body);
    },
  });

  static says(content: unknown): Response {
    const message = { content: JSON.stringify(content) };
    return Response.json({ choices: [{ message }] });
  }

  spec(name = 'm-1', key = KEY) {
    return { url: `http://127.0.0.1:${this.server.port}/v1`, name, key };
  }

  stop() {
    return this.server.stop(true);
  }
}
let model: ModelServer;
let spec: ReturnType<ModelServer['spec']> | undefined;

const dataDir = () => dir().file('data');
const newApp = () =>
  new App(
    {
      mode: 'test',
      dataDir: dataDir(),
      users: {
        people: [person({ uuid: ANN, name: 'Анна', telegramId: 1001 })],
      },
      model: spec,
    },
    { logger, clock: () => now },
  );

/** Команда — как новый процесс. */
async function run(...argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await new RunnerCli(newApp()).run(argv, {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  });
  return { code, out: out.join(''), err: err.join('\n') };
}
const call = async (operation: string, input: object, ...by: string[]) => {
  const json = JSON.stringify(input);
  const { out } = await run('call', operation, '--input', json, ...by);
  const res = JSON.parse(out);
  if (!res.ok) throw new Error(out);
  return res.value;
};
const act = (operation: string, input: object) =>
  call(operation, input, '--user', ANN);

/** Проход заданий, как командой: сколько сорвалось в каждом. */
const jobs = async () => {
  const { code, out } = await run('jobs');
  const { parseQuietSessions: parse, recordWork: record } = JSON.parse(out);
  return [code, parse.value?.failed, record.value?.failed];
};
/** Записи проекта, как их видит гость. */
const works = (projectId: string) => call('labor.listWork', { projectId });

const project = async (polisId: string, name: string) => {
  const input = { polisId, name, result: 'Работает', managerId: ANN };
  const { projectId } = await act('projects.createProject', input);
  return projectId as string;
};

beforeEach(async () => {
  logger = new MemoryLogger();
  now = NOW;
  model = new ModelServer();
  spec = model.spec();
  const { polisId } = await act('polis.registerPolis', {
    name: 'u7',
    leaderId: ANN,
    basis: 'так решили',
  });
  polis = await project(polisId, 'polis');
  school = await project(polisId, 'school');
});
afterEach(() => model.stop());

let rows = 0;
const row = (minute: number, fields: object) =>
  `${JSON.stringify({
    uuid: `строка-${rows++}`,
    timestamp: new Date(START + minute * MINUTE).toISOString(),
    cwd: '/w/polis',
    ...fields,
  })}\n`;
const human = (minute: number, content: string, kind = 'human') =>
  row(minute, { type: 'user', origin: { kind }, message: { content } });
const agent = (minute: number, repo: string, text: string) =>
  row(minute, {
    type: 'assistant',
    message: {
      content: [
        { type: 'text', text },
        {
          type: 'tool_use',
          name: 'Edit',
          input: { file_path: `/w/${repo}/a.ts`, new_string: OUTPUT },
        },
      ],
    },
  });
const output = (minute: number) =>
  row(minute, {
    type: 'user',
    toolUseResult: { stdout: OUTPUT },
    message: { content: [{ type: 'tool_result', content: OUTPUT }] },
  });

/** Два проекта polis и чужой; последний ход остаётся открытым. */
const session = () =>
  [
    human(0, `почини вход, вот ключ ${TOKEN}`),
    agent(1, 'polis', OURS),
    output(2),
    human(3, `теперь ${ALIEN}`),
    agent(4, 'alien-shop', ALIEN),
    human(6, 'а в школе поправь меню', 'channel'),
    agent(8, 'school', 'поправил меню'),
    human(9, 'спасибо'),
  ].join('');

const accept = (text = session(), name = 's-1') =>
  act('artifacts.acceptSessionPart', {
    agent: 'claude-code',
    session: name,
    file: `${name}.jsonl`,
    from: 0,
    text,
    projects: ['polis', 'school'].map((name) => ({
      dir: `/w/${name}`,
      project: `u7/${name}`,
    })),
  });

/** Распакованные состояния базы. */
const states = (file: string, table: string) => {
  const db = new Database(join(dataDir(), file), { readonly: true });
  const saved = db.query(`SELECT state FROM ${table}`).all() as {
    state: Uint8Array<ArrayBuffer>;
  }[];
  db.close();
  return saved
    .map(({ state }) => Bun.zstdDecompressSync(state).toString())
    .join('\n');
};

describe('сессия становится записью', () => {
  it('у каждого проекта своя запись с тем, что вырезано; чужого и секретов нет нигде', async () => {
    await accept();
    expect(await jobs()).toEqual([0, 0, 0]);
    expect(await works(polis)).toEqual([]);

    now += 30 * MINUTE;
    expect(await jobs()).toEqual([0, 0, 0]);

    const [mine, ...others] = await works(polis);
    expect(others).toEqual([]);
    expect(mine).toEqual({
      workId: expect.any(String),
      person: { personId: ANN, name: 'Анна' },
      agent: 'claude-code',
      startedAt: START,
      endedAt: START + 2 * MINUTE,
      text: { topic: TOPIC, phrase: PHRASE, blocker: BLOCKER },
      cut: [{ what: 'token', count: 1 }],
      recordedAt: now,
    });
    expect(await works(school)).toMatchObject([
      { startedAt: START + 6 * MINUTE, text: { topic: 'Меню' }, cut: [] },
    ]);

    // Модели — свои слова, очищенные, и ключ — только заголовком.
    expect(model.asked).toHaveLength(2);
    const sent = model.asked.map(({ body }) => body).join('\n');
    expect(sent).toContain(OURS);
    expect(sent).toContain('[вырезано: токен]');
    for (const word of FORBIDDEN) expect(sent).not.toContain(word);

    const paths = readdirSync(dataDir(), {
      recursive: true,
      withFileTypes: true,
    })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name));
    const read = (found: string[]) =>
      found.map((path) => readFileSync(path, 'utf8')).join('\n');
    const oplog = read(paths.filter((path) => path.includes('oplog')));
    const sessions = states('artifacts.db', 'session');
    const records = states('labor.db', 'work');
    const log = JSON.stringify(logger.records);
    // Поиск видит то, что быть должно.
    expect(sessions).toContain(OURS);
    const answered = [TOPIC, PHRASE, BLOCKER, DETAILS];
    for (const word of answered) expect(records).toContain(word);
    for (const op of ['parseQuietSessions', 'recordWork', 'confirmRecorded']) {
      expect(oplog).toContain(`"op":"${op}"`);
    }
    for (const place of [read(paths), oplog, sessions, records, log]) {
      for (const word of FORBIDDEN) expect(place).not.toContain(word);
    }
    for (const place of [oplog, log]) {
      for (const word of [OURS, ...answered, 'поправил меню']) {
        expect(place).not.toContain(word);
      }
    }
  });

  it('запись агента: своя запись «Труда», и с меткой прежнего клиента — со стадией; слов её нет ни в журнале, ни в логе', async () => {
    const said = 'вход-чинит-себя-сам-4e1';
    const note = (minute: number, fields: object) => {
      const at = START + minute * MINUTE;
      const mark = { v: 1, at, project: 'u7/polis', ...fields };
      const content = `записано\npolis-work ${JSON.stringify(mark)}\n`;
      const result = { type: 'tool_result', content };
      return row(minute, { type: 'user', message: { content: [result] } });
    };
    const text = [
      human(0, 'почини вход'),
      agent(1, 'polis', 'чиню'),
      note(2, { text: `${said} ${TOKEN}`, stage: 2, blocker: said }),
      human(4, 'и меню'),
      agent(5, 'school', 'поправил меню'),
      note(6, { text: said, explicit: true }),
      agent(7, 'polis', OURS),
    ].join('');
    await accept(text);
    now += 30 * MINUTE;
    await jobs();

    const listed = await works(polis);
    expect(listed).toHaveLength(2);
    for (const work of listed) expect(work).not.toHaveProperty('stage');
    expect(await works(school)).toEqual([]);
    const [first = ''] = model.asked.map(({ body }) => body);
    expect(first).toContain(`Запись агента: ${said} [вырезано: токен]`);

    const files = readdirSync(dataDir(), { recursive: true })
      .map(String)
      .filter((path) => path.includes('oplog') && path.endsWith('.jsonl'))
      .map((path) => readFileSync(join(dataDir(), path), 'utf8'));
    expect(files.join('')).toContain('acceptSessionPart');
    for (const place of [...files, JSON.stringify(logger.records)]) {
      expect(place).not.toContain(said);
    }
  });

  it('проект назван, а внутри идёт одна вложенная — запись её; начали позже работы — самого проекта', async () => {
    const nested = async (goalId: string, name: string) => {
      const goal = { goalId, name, result: 'Работает', managerId: ANN };
      const { projectId } = await act('projects.addGoal', goal);
      await act('projects.startGoal', { projectId });
      return projectId as string;
    };
    const late = await nested(school, 'Меню');
    now = START - MINUTE;
    const login = await nested(polis, 'Вход');
    now = NOW;
    await accept();
    now += 30 * MINUTE;
    await jobs();

    expect(await works(polis)).toEqual([]);
    expect(await works(login)).toMatchObject([{ text: { topic: TOPIC } }]);
    expect(await works(late)).toEqual([]);
    expect(await works(school)).toMatchObject([{ text: { topic: 'Меню' } }]);
    const asked = { projectId: polis, nested: true };
    const { topics } = await call('labor.getProjectWork', asked);
    expect(topics).toMatchObject([{ works: [{ projectId: login }] }]);
  });

  it('модель молчит, ответила негодным — кусок ждёт всё дольше; потом запись одна', async () => {
    await accept();
    now += 30 * MINUTE;
    const good = model.answer;
    const failures = [
      () => new Response(BODY, { status: 503 }),
      () => ModelServer.says({ note: BODY }),
      () => new Response(BODY),
    ];
    let pause = 1;
    for (const failure of failures) {
      model.answer = failure;
      expect(await jobs()).toEqual([0, 0, 0]);
      const { length } = model.asked;
      now += pause * MINUTE - 1;
      await jobs();
      expect(model.asked).toHaveLength(length);
      now += 1;
      pause *= 2;
    }
    expect(await works(polis)).toEqual([]);
    const log = JSON.stringify(logger.records);
    for (const reason of ['код 503', 'не по схеме', 'не JSON']) {
      expect(log).toContain(reason);
    }
    for (const word of [...FORBIDDEN, OURS]) expect(log).not.toContain(word);

    model.answer = good;
    await jobs();
    await jobs();
    expect(await works(polis)).toHaveLength(1);
    expect(await works(school)).toHaveLength(1);
  });

  it('сбой между разбором и записью, между записью и подтверждением — запись одна', async () => {
    await accept();
    now += 30 * MINUTE;
    const [labor, artifacts] = ['labor.db', 'artifacts.db'].map((name) =>
      join(dataDir(), name),
    ) as [string, string];
    // На месте базы каталог: записать некуда.
    mkdirSync(labor);
    expect((await jobs())[1]).toBe(0);
    const unconfirmed = dir().file('artifacts-before.db');
    copyFileSync(artifacts, unconfirmed);
    rmSync(labor, { recursive: true });

    await jobs();
    const before = await works(polis);
    expect(before).toHaveLength(1);
    // Запись есть, а подтверждение «не дошло».
    copyFileSync(unconfirmed, artifacts);
    expect(states('artifacts.db', 'session')).not.toContain('recordedAt');

    now += MINUTE;
    expect(await jobs()).toEqual([0, 0, 0]);
    expect(await works(polis)).toEqual(before);
    expect(states('artifacts.db', 'session')).toContain('recordedAt');
    expect(model.asked).toHaveLength(2);
  });

  it('другие настройки — спрашивают другую модель, с её ключом и именем', async () => {
    const other = new ModelServer();
    try {
      await accept();
      now += 30 * MINUTE;
      spec = other.spec('m-2', 'another-key');
      await jobs();
      expect(model.asked).toEqual([]);
      expect(other.asked[0]).toMatchObject({
        path: '/v1/chat/completions',
        auth: 'Bearer another-key',
      });
      expect(other.asked[0]?.body).toContain('"model":"m-2"');
      expect(states('labor.db', 'work')).toContain('"model":"m-2"');
    } finally {
      await other.stop();
    }
  });

  it('модель не названа — jobs говорит об этом, код 3', async () => {
    spec = undefined;
    const { code, out, err } = await run('jobs');
    expect([code, out]).toEqual([3, '']);
    expect(err).toContain('MODEL_URL, MODEL_NAME, MODEL_KEY');
  });
});
