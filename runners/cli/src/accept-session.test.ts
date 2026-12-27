import { Database } from 'bun:sqlite';
import { beforeEach, describe, expect, it } from 'bun:test';
import {
  appendFileSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { App } from '@polis/assembly';
import { MemoryLogger, testUuid, useTempDir } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { RunnerCli } from './runner-cli';

// Приёмка Ф1а целиком: файл сессии → `call` из файла → база, журнал и лог.
// Всё в файле выдумано; искомое — слова, которых больше нигде нет.

const ANN = testUuid('ann');
const NOW = Date.UTC(2027, 0, 11, 9);
const MINUTE = 60_000;

const TOKEN = `ghp_${'q7W8'.repeat(9)}`;
const OUTPUT = 'вывод-инструмента-7c1';
const SECRET_COMMAND = 'команда-инструмента-9f2';
const ALIEN = 'слова-чужого-проекта-3b5';
const ALIEN_DIR = 'alien-shop';
const OURS = 'починил-вход-на-главной-8d4';
/** Чего не должно остаться нигде. */
const FORBIDDEN = [TOKEN, OUTPUT, SECRET_COMMAND, ALIEN, ALIEN_DIR];

const PROJECTS = [
  { dir: '/home/ann/w/polis', project: 'u7/polis' },
  { dir: '/home/ann/w/school', project: 'U7/School' },
  { dir: `/home/ann/w/${ALIEN_DIR}`, project: `other/${ALIEN_DIR}` },
];

const dir = useTempDir('accept-session-');
let logger: MemoryLogger;
let now: number;
let polis: string;
let school: string;

const env = () => ({
  mode: 'test' as const,
  dataDir: dir().file('data'),
  users: {
    people: [person({ uuid: ANN, name: 'Анна', telegramId: 1001 })],
  },
});

/** Команда — как новый процесс; ответ разобран. */
async function run(...argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const app = new App(env(), { logger, clock: () => now });
  const code = await new RunnerCli(app).run([...argv, '--user', ANN], {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  });
  return { code, out: out.join(''), err: err.join('\n') };
}

const call = async (operation: string, input: object) =>
  JSON.parse(
    (await run('call', operation, '--input', JSON.stringify(input))).out,
  );

/** Подаёт файлом и отдаёт ответ. */
async function accept(input: unknown) {
  const path = dir().file('part.json');
  writeFileSync(path, JSON.stringify(input));
  const res = await run(
    'call',
    'artifacts.acceptSessionPart',
    '--input-file',
    path,
  );
  return JSON.parse(res.out);
}

async function project(polisId: string, name: string) {
  const created = await call('projects.createProject', {
    polisId,
    name,
    result: 'Работает',
    managerId: ANN,
  });
  return created.value.projectId as string;
}

beforeEach(async () => {
  logger = new MemoryLogger();
  now = NOW;
  const company = await call('polis.registerPolis', {
    name: 'u7',
    leaderId: ANN,
    basis: 'так решили',
  });
  const { polisId } = company.value;
  polis = await project(polisId, 'polis');
  school = await project(polisId, 'school');
});

let rows = 0;
const row = (minute: number, fields: object) =>
  `${JSON.stringify({
    uuid: `строка-${rows++}`,
    timestamp: new Date(NOW - 60 * MINUTE + minute * MINUTE).toISOString(),
    cwd: '/home/ann/w/polis',
    ...fields,
  })}\n`;
const human = (minute: number, content: string, kind = 'human') =>
  row(minute, { type: 'user', origin: { kind }, message: { content } });
const agent = (minute: number, repo: string, said: string) =>
  row(minute, {
    type: 'assistant',
    message: {
      content: [
        { type: 'text', text: said },
        {
          type: 'tool_use',
          name: 'Edit',
          input: { file_path: `/home/ann/w/${repo}/a.ts`, new_string: OUTPUT },
        },
        {
          type: 'tool_use',
          name: 'Bash',
          input: { command: `echo ${SECRET_COMMAND}` },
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
const queued = (minute: number, prompt: string, kind = 'human') =>
  row(minute, {
    type: 'attachment',
    attachment: { type: 'queued_command', prompt, origin: { kind } },
  });

/** Два проекта polis, один чужой, ключ в реплике, вывод, битая строка. */
const session = () =>
  [
    `${JSON.stringify({ type: 'mode', cwd: '/home/ann/w/polis' })}\n`,
    human(0, `почини вход, вот ключ ${TOKEN}`),
    agent(1, 'polis', OURS),
    output(2),
    '{"type":"assistant","message":\n',
    queued(3, 'и тесты допиши'),
    agent(4, 'polis', 'пишу'),
    human(5, 'готово, передаю', 'peer'),
    human(5, 'задача кончилась', 'task-notification'),
    row(5, {
      type: 'user',
      message: { content: '<command-name>/clear</command-name>' },
    }),
    human(6, `теперь ${ALIEN}`),
    agent(7, ALIEN_DIR, `${ALIEN} и ключ ${TOKEN}`),
    output(8),
    human(9, 'а в школе поправь меню', 'channel'),
    agent(10, 'school', 'поправил меню'),
    human(11, 'спасибо'),
  ].join('');

const part = (text = session(), extra: object = {}) => ({
  agent: 'claude-code',
  session: 's-1',
  file: 's-1.jsonl',
  head: text.split('\n')[0],
  from: 0,
  text,
  projects: PROJECTS,
  ...extra,
});

/** Файлы каталога данных, журнал и лог. База сжата: её читает `states`. */
const leftovers = () => {
  const { dataDir } = env();
  const paths = readdirSync(dataDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  const text = (found: readonly string[]) =>
    found.map((path) => readFileSync(path, 'latin1')).join('\n');
  return {
    files: text(paths),
    oplog: text(paths.filter((path) => path.includes('oplog'))),
    log: JSON.stringify(logger.records),
  };
};
/** Слово, как его видно в файле, прочитанном байтами. */
const bytes = (word: string) => Buffer.from(word).toString('latin1');

const states = () => {
  const db = new Database(join(env().dataDir, 'artifacts.db'));
  const saved = db.query('SELECT state FROM session').all() as {
    state: Uint8Array<ArrayBuffer>;
  }[];
  return saved.map(({ state }) =>
    JSON.parse(Bun.zstdDecompressSync(state).toString()),
  );
};

const expectClean = (places: readonly string[]) => {
  for (const place of places) {
    for (const word of FORBIDDEN) {
      expect(place).not.toContain(word);
      expect(place).not.toContain(bytes(word));
    }
  }
};

describe('приём сессии через call', () => {
  it('у каждого проекта свои ходы; ответ считает взятое, отброшенное и вырезанное', async () => {
    const text = session();
    const last = text.lastIndexOf('{"uuid"');
    const kept = Buffer.byteLength(text.slice(0, last));

    expect(await accept(part(text))).toEqual({
      ok: true,
      value: {
        kept,
        next: Buffer.byteLength(text),
        turns: [
          { projectId: polis, count: 2 },
          { projectId: school, count: 1 },
        ],
        dropped: { outside: 1, known: 0, broken: 1 },
        cut: [{ what: 'token', count: 1 }],
        unknown: [`other/${ALIEN_DIR}`],
      },
    });
    const [{ turns, personId }] = states();
    expect(personId).toBe(ANN);
    expect(
      turns.map(
        (t: { projectId: string; reply: object; answers: string[] }) => [
          t.projectId,
          t.reply,
          t.answers,
        ],
      ),
    ).toEqual([
      [
        polis,
        {
          source: 'human',
          text: 'почини вход, вот ключ [вырезано: токен]',
        },
        [OURS],
      ],
      [polis, { source: 'human', text: 'и тесты допиши' }, ['пишу']],
      [
        school,
        { source: 'channel', text: 'а в школе поправь меню' },
        ['поправил меню'],
      ],
    ]);
  });

  it('успех: ни ключа, ни вывода, ни чужого — ни в базе, ни в журнале, ни в логе', async () => {
    await accept(part());
    const { files, oplog, log } = leftovers();
    const state = JSON.stringify(states());
    // Поиск видит то, что быть должно.
    expect(state).toContain(OURS);
    expect(oplog).toContain('acceptSessionPart');
    expect(oplog).toContain('listOpenProjects');
    expect(files).toContain('s-1.jsonl');
    expectClean([files, oplog, state, log]);
    // Слова своих проектов — только в базе: в журнал не идут и очищенными.
    expect(oplog).not.toContain(bytes(OURS));
  });

  it('след — без ключа повтора: часть не остаётся в памяти на сутки', async () => {
    await accept(part());
    const record = leftovers()
      .oplog.split('\n')
      .find((line) => line.includes('"op":"acceptSessionPart"'));
    expect(JSON.parse(record ?? '').trace.cause.generated).toBe(true);
  });

  it('отказ схемы: в журнале — отказ и поле, а содержимого нет', async () => {
    const text = session();
    const wrong: [unknown, string][] = [
      [part(text, { txt: text }), 'txt'],
      [part(text, { text: [text] }), 'text'],
      [part(text, { projects: ALIEN_DIR }), 'projects'],
      [part(text, { projects: { [ALIEN_DIR]: ALIEN } }), 'projects'],
      [
        part(text, { projects: [{ dir: ALIEN_DIR, project: '' }] }),
        'projects.0.dir',
      ],
      [part(text, { head: { text } }), 'head'],
      [part(text, { file: `/home/ann/w/${ALIEN_DIR}/s.jsonl` }), 'file'],
      [part(text, { session: text }), 'session'],
      [part(text, { from: text }), 'from'],
      [part(text, { agent: text }), 'agent'],
      [text, ''],
      // Массив для схемы — объект без полей: отказ называет первое.
      [[text], 'agent'],
    ];
    for (const [input, path] of wrong) {
      const { ok, error } = await accept(input);
      expect([ok, error.code]).toEqual([false, 'INPUT_VALIDATION']);
      expect(error.payload.issues[0].path).toBe(path);
      expectClean([JSON.stringify(error)]);
    }
    const { files, oplog, log } = leftovers();
    expect(oplog.match(/INPUT_VALIDATION/g)).toHaveLength(wrong.length);
    expect(oplog).toContain('"txt"');
    expectClean([files, oplog, log]);
  });

  it('исключение: лог его видит, а содержимого не видит', async () => {
    await accept(part());
    // Соседний файл не читается, затем — своя база.
    appendFileSync(join(env().dataDir, 'projects.project.json'), '}');
    const neighbour = await accept(part(session(), { session: 's-2' }));
    writeFileSync(join(env().dataDir, 'artifacts.db'), 'не база'.repeat(500));
    const own = await accept(part(session(), { session: 's-3' }));

    for (const { error } of [neighbour, own]) {
      expect(error.code).toBe('SERVER_INTERNAL');
    }
    const { files, oplog, log } = leftovers();
    expect(log).toContain('acceptSessionPart');
    expect(log).toContain('listOpenProjects');
    expectClean([files, oplog, log]);
  });

  it('та же часть второй раз ничего не меняет; откуда слать, говорит отказ', async () => {
    const text = session();
    const first = await accept(part(text));
    const before = states();

    now += MINUTE;
    const again = await accept(part(text));
    // У каждой команды память своя: незаконченный ход шлют заново, с kept.
    const { kept } = first.value;
    expect(again.error).toMatchObject({
      code: 'SESSION_WRONG_FROM',
      payload: { kept, next: kept },
    });
    const tail = Buffer.from(text).subarray(kept).toString();
    const rest = { from: kept, text: tail };
    expect((await accept(part(text, rest))).value).toMatchObject({
      kept,
      turns: [],
    });
    expect(states()).toEqual(before);

    // Прошло 15 минут без прибавки — последний ход закрыт.
    now += 14 * MINUTE;
    const closed = await accept(part(text, rest));
    expect(closed.value).toMatchObject({
      kept: Buffer.byteLength(text),
      turns: [{ projectId: school, count: 1 }],
    });
    expect(states()[0].turns).toHaveLength(4);
  });
});
