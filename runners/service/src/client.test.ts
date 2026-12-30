import { Database } from 'bun:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  appendFileSync,
  chmodSync,
  mkdirSync,
  readFileSync,
  rmSync,
  utimesSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { App } from '@polis/assembly';
import { type Config, PolisClient, run as runClient } from '@polis/client';
import { GuestCaller, UserCaller } from 'dmg-core';
import {
  expectOk,
  MemoryLogger,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { IntakeKeys } from './intake-keys';
import { IntakeServer } from './intake-server';

// Приёмка клиента на машине против настоящего приёма. Дом человека — временный
// каталог, всё в нём выдумано; между клиентом и приёмом — посредник, который
// видит тела.

const ANN = testUuid('ann');
const KEY = 'a'.repeat(43);
const MINUTE = 60_000;
const NOW = Date.UTC(2027, 0, 11, 9);
const START = NOW - 200 * MINUTE;
const PROJECT = 'u7/polis';
const MB = 1024 * 1024;
const LIMIT = 8 * MB;
/** Приметное: не должно попасть в журнал клиента. */
const WORDS = 'приметное-слово-5d1';
const CLAUDE = '.claude/projects/-home-ann-zxq';
const PI = '.pi/agent/sessions/--home-ann-zxq--';
const MARKS = '.local/state/polis-client/marks.json';
const CONFIG = '.config/polis-client/config.json';

const data = useTempDir('client-data-');
const home = useTempDir('client-home-');
let now: number;
let app: App;
let intake: IntakeServer;
let model: Bun.Server<undefined>;
let proxy: Bun.Server<undefined>;
let polisId: string;
let projectId: string;
let said: string[];
/** Каталоги проектов в настройке клиента. */
let projects: Config['projects'];
/** Что спросили у модели. */
let asked: string[];

/** Часть, какой она ушла с машины. */
type Part = {
  agent: string;
  session: string;
  file: string;
  head?: string;
  from: number;
  text: string;
  projects: { dir: string; project: string }[];
};
let sent: Part[];
let bodies: string[];
/** Ответ посредника вместо приёма; нет — часть идёт дальше. */
let answer: ((part: Part) => Response | undefined) | undefined;
/** Часть приёму отдана, а ответ не доходит. */
let lose: boolean;

function startProxy(port = 0) {
  proxy = Bun.serve({
    hostname: '127.0.0.1',
    port,
    maxRequestBodySize: 32 * MB,
    fetch: async (request, server) => {
      if (request.method === 'GET') {
        const { pathname } = new URL(request.url);
        return fetch(`${intake.url}${pathname}`, { headers: request.headers });
      }
      const packed = new Uint8Array(await request.arrayBuffer());
      const body = new TextDecoder().decode(Bun.gunzipSync(packed));
      const part = JSON.parse(body) as Part;
      bodies.push(body);
      sent.push(part);
      const own = answer?.(part);
      if (own) return own;
      const taken = await fetch(`${intake.url}/session-parts`, {
        method: 'POST',
        headers: { authorization: request.headers.get('authorization') ?? '' },
        body: packed,
      });
      if (lose) {
        lose = false;
        server.stop(true);
      }
      return new Response(await taken.text(), { status: taken.status });
    },
  });
}

function startApp() {
  app = new App(
    {
      mode: 'test',
      dataDir: data().path,
      users: { people: [person({ uuid: ANN, name: 'Анна', telegramId: 1 })] },
      model: { url: `http://127.0.0.1:${model.port}`, name: 'm', key: 'k' },
    },
    { logger: new MemoryLogger(), clock: () => now },
  );
  const keys = IntakeKeys.parse(`${KEY}:${ANN}`);
  intake = IntakeServer.start(app, { port: 0, keys }, new MemoryLogger());
}

const act = async (module: string, uc: string, input: object) =>
  expectOk(
    await app.dispatchByName(
      module,
      { uc, input },
      new UserCaller({ uuid: ANN }),
      testTrace(),
    ),
  ) as Record<string, string>;

const at = (...path: string[]) => join(home().path, ...path);
const repo = (name: string) => at('dev', name);

beforeEach(async () => {
  now = NOW;
  [sent, bodies, said, asked] = [[], [], [], []];
  projects = { [repo('polis')]: PROJECT };
  answer = undefined;
  lose = false;
  model = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      const { messages } = (await request.json()) as {
        messages: { content: string }[];
      };
      const talk = messages.at(-1)?.content ?? '';
      asked.push(talk);
      // Запись агента модель повторяет дословно: видно, что слова — его.
      const noted = /^Запись агента: (.*)$/m.exec(talk)?.[1];
      const phrase = noted ?? 'Войти можно';
      const content = JSON.stringify({ topic: 'Вход', phrase });
      return Response.json({ choices: [{ message: { content } }] });
    },
  });
  startApp();
  startProxy();
  ({ polisId = '' } = await act('polis', 'registerPolis', {
    name: 'u7',
    leaderId: ANN,
    basis: 'так решили',
  }));
  const plan = { polisId, name: 'polis', result: 'Есть', managerId: ANN };
  ({ projectId = '' } = await act('projects', 'createProject', plan));
  for (const name of ['polis', 'alien', 'tree']) {
    mkdirSync(repo(name), { recursive: true });
  }
});
afterEach(async () => {
  await proxy.stop(true);
  await intake.stop();
  await model.stop(true);
});

/** Проход клиента; каждый — новый, как запуск по таймеру. */
const pass = (over: Partial<Config> = {}) =>
  new PolisClient({
    config: {
      url: `http://127.0.0.1:${proxy.port}`,
      key: KEY,
      projects,
      ...over,
    },
    home: home().path,
    now: () => now,
    log: (line) => said.push(line),
  }).pass();

/** Проходы через пять минут; что ушло за них. */
async function later(passes = 1) {
  const from = sent.length;
  for (let i = 0; i < passes; i++) {
    now += 5 * MINUTE;
    expect(await pass()).toBe(true);
  }
  return sent.slice(from);
}
/** Полчаса проходов и разбор: что затихло, легло записями. */
async function settle() {
  await later(6);
  await app.runJobs();
}

/** Дописать в файл дома; время изменения — по тем же часам. */
function write(path: string, text: string, when = now) {
  mkdirSync(dirname(at(path)), { recursive: true });
  appendFileSync(at(path), text);
  utimesSync(at(path), when / 1000, when / 1000);
}
const size = (text: string) => Buffer.byteLength(text);
const marks = () => readFileSync(at(MARKS), 'utf8');

let rows = 0;
const row = (minute: number, fields: object, cwd = repo('polis')) =>
  `${JSON.stringify({
    uuid: `строка-${rows++}`,
    timestamp: new Date(START + minute * MINUTE).toISOString(),
    cwd,
    ...fields,
  })}\n`;
const human = (minute: number, content: string) =>
  row(minute, {
    type: 'user',
    origin: { kind: 'human' },
    message: { content },
  });
const work = (minute: number, text: string, tree = 'polis') => {
  const input = { file_path: join(repo(tree), 'a.ts') };
  const content = [
    { type: 'text', text },
    { type: 'tool_use', name: 'Edit', input },
  ];
  return row(minute, { type: 'assistant', message: { content } });
};

const piHead = (session: string, minute: number, cwd: string) => {
  const timestamp = new Date(START + minute * MINUTE).toISOString();
  const header = { type: 'session', version: 3, id: session, timestamp, cwd };
  return JSON.stringify(header);
};
const piRow = (minute: number, role: string, content: object[]) =>
  `${JSON.stringify({
    type: 'message',
    id: `pi-${rows++}`,
    parentId: null,
    timestamp: new Date(START + minute * MINUTE).toISOString(),
    message: { role, content },
  })}\n`;
const piHuman = (minute: number, text: string) =>
  piRow(minute, 'user', [{ type: 'text', text }]);
const piEdit = (minute: number, path: string) => {
  const call = { type: 'toolCall', name: 'edit', arguments: { path } };
  return piRow(minute, 'assistant', [call]);
};

const works = async (of = projectId) => {
  const command = { uc: 'listWork', input: { projectId: of } };
  const listed = await app.dispatchByName(
    'labor',
    command,
    new GuestCaller(),
    testTrace(),
  );
  return expectOk(listed) as { startedAt: number; endedAt: number }[];
};
type Saved = {
  agent: string;
  turns: { reply?: { text: string }; answers: string[] }[];
};
/** Сессии, какими их видит другой процесс: с диска. */
const saved = (): Saved[] => {
  const db = new Database(data().file('artifacts.db'), { readonly: true });
  const found = db.query('SELECT state FROM session').all() as {
    state: Uint8Array<ArrayBuffer>;
  }[];
  db.close();
  return found.map(({ state }) =>
    JSON.parse(Bun.zstdDecompressSync(state).toString()),
  );
};
const turns = () =>
  saved().flatMap((session) =>
    session.turns.map(({ reply, answers }) => [reply?.text, answers]),
  );

describe('сессия сама доходит до записи', () => {
  const S1 = `${CLAUDE}/s-1.jsonl`;

  it('реплика, работа, реплика — запись у проекта с временем из файла', async () => {
    await pass();
    write(S1, human(0, WORDS) + work(1, WORDS) + human(2, 'спасибо'));

    await pass();
    await settle();

    expect(await works()).toMatchObject([{ startedAt: START }]);
    expect(said).toEqual(['отдано: файлов 1, частей 1']);
    expect(sent[0]).toMatchObject({
      agent: 'claude-code',
      session: 's-1',
      file: 's-1.jsonl',
      from: 0,
    });
    expect(sent[0]).not.toHaveProperty('head');
  });

  it('одна реплика и помощник (kept 0) — напоминания закрывают ход, запись есть', async () => {
    await pass();
    const main = human(0, 'сделай') + work(1, 'готово');
    const order = { type: 'user', message: { content: 'поручение' } };
    const helper = row(2, order) + work(3, 'шаг');
    write(S1, main);
    write(`${CLAUDE}/s-1/subagents/agent-1.jsonl`, helper);

    await pass();
    expect(sent.map(({ session, file }) => [session, file]).sort()).toEqual([
      ['s-1', 'agent-1.jsonl'],
      ['s-1', 's-1.jsonl'],
    ]);
    const reminders = await later();
    expect(reminders.map(({ from, text }) => [from, text]).sort()).toEqual(
      [main, helper].map((text) => [size(text), '']).sort(),
    );
    await settle();

    expect(await works()).toMatchObject([
      { startedAt: START, endedAt: START + 3 * MINUTE },
    ]);
  });

  it('второй проход шлёт только новое, недописанное ждёт, без нового и без хвоста — ни запроса', async () => {
    await pass();
    const first = human(0, 'раз') + work(1, 'раз готово');
    const next = human(2, 'два');
    write(S1, first + next.slice(0, 20));
    await pass();
    expect(sent.map(({ text }) => text)).toEqual([first]);

    write(S1, next.slice(20));
    expect(await later()).toMatchObject([{ from: size(first), text: next }]);

    // Напоминания закрывают ход: дальше говорить не о чем.
    await later(3);
    expect(await later(3)).toEqual([]);
    // Про отданное — по строке на проход, напоминания молчат.
    expect(said).toEqual(Array(2).fill('отдано: файлов 1, частей 1'));
  });

  it('строк ход и каталог запуска не дали — напоминания кончаются через 20 минут, новая строка — снова в деле', async () => {
    const summary = `${JSON.stringify({ type: 'summary', summary: 'x' })}\n`;
    await pass();
    write(S1, summary);
    await pass();

    expect(await later(3)).toHaveLength(3);
    now = NOW + 20 * MINUTE - 1;
    await pass();
    now = NOW + 20 * MINUTE;
    await pass();
    expect(sent).toHaveLength(6);
    expect(await later(12)).toEqual([]);

    const more = human(0, 'раз') + work(1, 'готово');
    write(S1, more);
    expect(await later()).toMatchObject([{ from: size(summary), text: more }]);
    expect(await later()).toMatchObject([{ text: '' }]);
  });

  it('приём не слушает — проход прерван, отметки прежние; через сутки работа доходит с временем из файла', async () => {
    await pass();
    const before = marks();
    write(S1, human(0, WORDS) + work(1, 'готово') + human(2, 'ок'));
    const { port = 0 } = proxy;
    await proxy.stop(true);

    expect(await pass()).toBe(false);
    expect(marks()).toBe(before);
    expect(said).toEqual(['нет связи — проход прерван']);

    now += 24 * 60 * MINUTE;
    startProxy(port);
    await pass();
    await settle();
    expect(await works()).toMatchObject([{ startedAt: START }]);
  });
});

describe('отметки разошлись с приёмом', () => {
  const S1 = `${CLAUDE}/s-1.jsonl`;
  const first = () => human(0, 'раз') + work(1, 'раз готово');
  const begun = () => human(2, 'два') + work(3, 'начал');

  async function restart() {
    await intake.stop();
    startApp();
  }

  it('сервис перезапущен посреди хода — отметка из отказа, итог тот же', async () => {
    await pass();
    const [done, open] = [first(), begun()];
    write(S1, done + open);
    await pass();

    // Нового нет: напоминание получает отказ, начатое уходит заново.
    await restart();
    expect(await later()).toMatchObject([
      { from: size(done + open), text: '' },
      { from: size(done), text: open },
    ]);

    await restart();
    const more = work(4, 'продолжил') + work(5, 'кончил') + human(6, 'спасибо');
    write(S1, more);
    expect(await later()).toMatchObject([
      { from: size(done + open), text: more },
      { from: size(done), text: open + more },
    ]);
    await settle();

    expect(turns()).toEqual([
      ['раз', ['раз готово']],
      ['два', ['начал', 'продолжил', 'кончил']],
      ['спасибо', []],
    ]);
    expect(await works()).toHaveLength(1);
  });

  it('ответ потерян после долгой паузы — второй записи нет, а ход всё равно закрыт', async () => {
    await pass();
    const content = first() + human(2, 'ок');
    write(S1, content);
    await pass();
    // Машина спала: срок напоминаний по прежней отметке давно вышел.
    now += 30 * MINUTE;
    const more = work(3, 'сделал') + human(4, 'спасибо');
    write(S1, more);
    const { port = 0 } = proxy;
    lose = true;
    expect(await pass()).toBe(false);
    expect(said.at(-1)).toBe('нет связи — проход прерван');
    startProxy(port);

    expect(await later()).toMatchObject([
      { from: size(content), text: more },
      { from: size(content + more), text: '' },
    ]);
    await settle();

    expect(turns()).toEqual([
      ['раз', ['раз готово']],
      ['ок', ['сделал']],
      ['спасибо', []],
    ]);
    expect(await works()).toHaveLength(1);
  });

  it('отметки удалены — файл идёт с отметки отказа, второй записи нет', async () => {
    await pass();
    write(S1, first() + human(2, 'ок'));
    await pass();
    await settle();
    const taken = turns();

    rmSync(at(MARKS));
    now += 5 * MINUTE;
    write(S1, '');
    expect(await pass()).toBe(true);
    await settle();

    expect(turns()).toEqual(taken);
    expect(await works()).toHaveLength(1);
  });

  const wrong = (next: number) => {
    const payload = { kept: next, next };
    const error = { code: 'SESSION_WRONG_FROM', payload };
    return Response.json({ ok: false, error }, { status: 409 });
  };

  it('отказ после взятой части — снова с повтором: не подряд', async () => {
    await pass();
    const [was, more] = [first(), begun()];
    write(S1, was);
    let asked = 0;
    answer = () => {
      asked++;
      // Пока шла первая часть, файл дорос — будет вторая.
      if (asked === 1) write(S1, more);
      return asked === 2 ? wrong(size(was)) : undefined;
    };

    expect(await pass()).toBe(true);

    expect(sent.map(({ from }) => from)).toEqual([0, size(was), size(was)]);
    expect(said).toEqual(['отдано: файлов 1, частей 2']);
  });

  it('второй отказ подряд — строка в журнал, другие файлы идут', async () => {
    await pass();
    write(S1, first(), now);
    write(`${CLAUDE}/s-2.jsonl`, begun(), now + 1000);
    answer = ({ file }) => (file === 's-1.jsonl' ? wrong(1) : undefined);

    expect(await pass()).toBe(true);

    expect(sent.map(({ file, from }) => [file, from])).toEqual([
      ['s-1.jsonl', 0],
      ['s-1.jsonl', 1],
      ['s-2.jsonl', 0],
    ]);
    expect(said).toEqual([
      's-1.jsonl: отказ 409 SESSION_WRONG_FROM',
      'отдано: файлов 1, частей 1',
    ]);
  });
});

describe('pi: первая строка с каждой частью', () => {
  it('каталог запуска чужой — правка по относительному пути во второй части проекту не достаётся', async () => {
    // Дом теста — в `/tmp`, а там ничьё: чужим каталог делает имя.
    projects[repo('alien')] = 'other/alien';
    const file = `${PI}/2027-01-11T05-00-00-000Z_p-1.jsonl`;
    const head = piHead('p-1', 0, repo('alien'));
    const ours = piHuman(1, 'в проекте') + piEdit(2, join(repo('polis'), 'a'));
    await pass();
    write(file, `${head}\n${ours}${piHuman(3, WORDS)}`);
    await pass();
    write(file, piEdit(4, 'b.ts') + piHuman(5, 'всё'));

    await later();
    await settle();

    expect(await works()).toMatchObject([{ startedAt: START + MINUTE }]);
    expect(turns()).toEqual([['в проекте', []]]);
    expect(JSON.stringify(saved())).not.toContain(WORDS);
    expect(sent[0]).toMatchObject({ agent: 'pi', session: 'p-1' });
    expect(sent.length).toBeGreaterThan(1);
    expect(sent.map((part) => part.head)).toEqual(sent.map(() => head));
  });

  it('история копии, часть которой пришла вторым проходом, — ни ходов, ни слов', async () => {
    const file = `${PI}/2027-01-11T05-09-00-000Z_p-2.jsonl`;
    const head = piHead('p-2', 9, repo('polis'));
    const old = (minute: number) =>
      piHuman(minute, WORDS) + piEdit(minute + 1, 'src/a.ts');
    await pass();
    write(file, `${head}\n${old(0)}`);
    await pass();
    write(file, old(2) + piHuman(10, 'своё') + piEdit(11, 'b.ts'));

    await later();
    await settle();

    expect(await works()).toMatchObject([{ startedAt: START + 10 * MINUTE }]);
    expect(turns()).toEqual([['своё', []]]);
    expect(JSON.stringify(saved())).not.toContain(WORDS);
  });
});

describe('polis work — от команды до «Труда»', () => {
  /** Что напечатала команда на `minute`-й минуте в каталоге проекта. */
  async function command(minute: number, ...args: string[]) {
    const out: string[] = [];
    const code = await runClient(args, {
      home: home().path,
      cwd: repo('polis'),
      now: () => START + minute * MINUTE,
      log: (line) => out.push(line),
      fail: (line) => out.push(line),
      stdin: async () => '',
    });
    expect([code, out.length]).toEqual([0, 2]);
    return `${out.join('\n')}\n`;
  }
  const text = (words: string) => ({ type: 'text', text: words });

  /** Строки вызова команды и её вывода в файле каждого агента. */
  const formats = [
    {
      agent: 'claude-code',
      path: `${CLAUDE}/s-1.jsonl`,
      start: () => human(0, 'почини вход') + work(1, 'чиню'),
      call: (minute: number, output: string) => {
        const input = { command: 'polis work …' };
        const use = { type: 'tool_use', name: 'Bash', input };
        const result = { type: 'tool_result', content: output };
        return (
          row(minute, { type: 'assistant', message: { content: [use] } }) +
          row(minute, { type: 'user', message: { content: [result] } })
        );
      },
      edit: (minute: number, path: string) => {
        const input = { file_path: path };
        const use = { type: 'tool_use', name: 'Edit', input };
        return row(minute, { type: 'assistant', message: { content: [use] } });
      },
    },
    {
      agent: 'pi',
      path: `${PI}/2027-01-11T05-00-00-000Z_p-1.jsonl`,
      start: () =>
        `${piHead('p-1', 0, repo('polis'))}\n${piHuman(0, 'почини вход')}${piEdit(1, 'a.ts')}`,
      call: (minute: number, output: string) => {
        const args = { command: 'polis work …' };
        const use = { type: 'toolCall', name: 'bash', arguments: args };
        return (
          piRow(minute, 'assistant', [use]) +
          piRow(minute, 'toolResult', [text(output)])
        );
      },
      edit: piEdit,
    },
  ];

  it.each(formats)(
    '$agent: проект и слова агента — в записи, у каждой свои',
    async ({ path, start, call, edit }) => {
      const plan = { polisId, name: 'school', result: 'Есть', managerId: ANN };
      const made = await act('projects', 'createProject', plan);
      const school = made.projectId ?? '';
      write(CONFIG, JSON.stringify({ url: intake.url, key: KEY, projects }));
      const first = await command(
        2,
        ...['work', 'Вход чинит себя сам.'],
        ...['--blocker', 'Ждём ключ'],
      );
      const second = await command(
        10,
        ...['work', 'Меню открывается.', '--project', 'U7/School'],
      );

      await pass();
      write(
        path,
        start() +
          call(2, first) +
          edit(4, join(repo('polis'), 'notes.md')) +
          edit(9, join(repo('polis'), 'menu.ts')) +
          call(10, second),
      );
      await pass();
      await settle();

      expect(await works()).toMatchObject([
        {
          startedAt: START,
          endedAt: START + 2 * MINUTE,
          text: { phrase: 'Вход чинит себя сам.' },
        },
      ]);
      expect(await works(school)).toMatchObject([
        {
          startedAt: START + 4 * MINUTE,
          text: { phrase: 'Меню открывается.' },
        },
      ]);
      expect(asked).toHaveLength(2);
      expect(asked[0]).toContain('Что мешает, по словам агента: Ждём ключ');
      expect(said).toEqual(['отдано: файлов 1, частей 1']);
    },
  );

  it('хвост после записи: коммит через минуту — её время, а не вторая запись', async () => {
    write(CONFIG, JSON.stringify({ url: intake.url, key: KEY, projects }));
    const output = await command(2, 'work', 'Вход чинит себя сам.');
    const [claude] = formats;
    if (!claude) throw new Error('образца нет');
    await pass();
    const tail = claude.edit(3, join(repo('polis'), 'notes.md'));
    write(claude.path, claude.start() + claude.call(2, output) + tail);
    await pass();
    await settle();

    expect(await works()).toMatchObject([
      { startedAt: START, endedAt: START + 3 * MINUTE },
    ]);
  });
});

describe('большие файлы', () => {
  const output = (minute: number) => {
    const content = [{ type: 'tool_result', content: 'x'.repeat(MB) }];
    return row(minute, { type: 'user', message: { content } });
  };

  it('20 МБ уходят частями до 8 МиБ из целых строк', async () => {
    await pass();
    const outputs = Array.from({ length: 20 }, () => output(1)).join('');
    const content = human(0, 'раз') + outputs + human(2, 'два');
    write(`${CLAUDE}/s-1.jsonl`, content);

    expect(await pass()).toBe(true);

    expect(sent).toHaveLength(3);
    for (const { text } of sent) {
      expect(size(text)).toBeLessThanOrEqual(LIMIT);
      expect(text).toEndWith('\n');
    }
    expect(sent.map(({ text }) => text).join('')).toBe(content);
    expect(said).toEqual(['отдано: файлов 1, частей 3']);
  });

  it('строка длиннее 8 МиБ — в журнал, другие файлы ушли', async () => {
    await pass();
    write(`${CLAUDE}/s-1.jsonl`, `${'x'.repeat(LIMIT)}\n`, now);
    write(`${CLAUDE}/s-2.jsonl`, human(0, 'раз'), now + 1000);

    expect(await pass()).toBe(true);

    expect(sent.map(({ file }) => file)).toEqual(['s-2.jsonl']);
    expect(said).toEqual([
      's-1.jsonl: строка длиннее предела',
      'отдано: файлов 1, частей 1',
    ]);
  });

  it('ход перед такой строкой закрывается напоминанием, запись есть', async () => {
    await pass();
    const turn = human(0, 'сделай') + work(1, 'готово');
    write(`${CLAUDE}/s-1.jsonl`, `${turn}${'x'.repeat(LIMIT)}\n`);

    await pass();
    const reminders = await later();
    expect(reminders.map(({ from, text }) => [from, text])).toEqual([
      [size(turn), ''],
    ]);
    await settle();

    expect(await works()).toMatchObject([{ startedAt: START }]);
  });
});

it('файл сессии не прочесть — строка в журнал, другие файлы ушли', async () => {
  await pass();
  write(`${CLAUDE}/s-1.jsonl`, human(0, 'раз'), now);
  write(`${CLAUDE}/s-2.jsonl`, human(0, 'раз'), now + 1000);
  chmodSync(at(`${CLAUDE}/s-1.jsonl`), 0);

  expect(await pass()).toBe(true);

  expect(sent.map(({ file }) => file)).toEqual(['s-2.jsonl']);
  expect(said).toEqual([
    's-1.jsonl: не прочесть',
    'отдано: файлов 1, частей 1',
  ]);
});

describe('каталоги проектов', () => {
  it('рабочая копия своей строкой — работа в ней у того же проекта', async () => {
    const projects = { [repo('polis')]: PROJECT, [repo('tree')]: 'U7/Polis' };
    await pass({ projects });
    write(
      `${CLAUDE}/s-1.jsonl`,
      human(0, 'раз') + work(1, 'готово', 'tree') + human(2, 'ок'),
    );

    await pass({ projects });
    await settle();

    expect(await works()).toMatchObject([{ startedAt: START }]);
    expect(said).toEqual(['отдано: файлов 1, частей 1']);
  });

  it('имени нет среди открытых — строка в журнал, остальное доходит', async () => {
    const projects = { [repo('polis')]: PROJECT, [repo('alien')]: 'u7/завод' };
    await pass({ projects });
    write(
      `${CLAUDE}/s-1.jsonl`,
      human(0, 'раз') + work(1, 'готово') + human(2, 'ок'),
    );

    await pass({ projects });

    expect(said).toEqual([
      'нет проекта «u7/завод»: поправь настройку',
      'отдано: файлов 1, частей 1',
    ]);
    await settle();
    expect(await works()).toMatchObject([{ startedAt: START }]);
  });
});

describe('имена сменили, настройка прежняя', () => {
  const GOAL = `${PROJECT}/Вход`;
  let goalId: string;
  beforeEach(async () => {
    projects = { [repo('polis')]: GOAL };
    const goal = { goalId: projectId, name: 'Вход', result: 'Можно войти' };
    ({ projectId: goalId = '' } = await act('projects', 'addGoal', goal));
    await act('projects', 'startGoal', { projectId: goalId });
  });
  const company = () => act('polis', 'renamePolis', { polisId, name: 'u8' });
  const outer = () =>
    act('projects', 'changeProject', { projectId, name: 'Полис' });
  const own = () =>
    act('projects', 'changeProject', { projectId: goalId, name: 'Дверь' });

  it.each([
    ['саму цель', [own], 'u7/polis/Дверь'],
    ['внешнюю', [outer], 'u7/Полис/Вход'],
    ['компанию', [company], 'u8/polis/Вход'],
    ['всё', [own, outer, company], 'u8/Полис/Дверь'],
  ])(
    '%s — работа, polis work и polis deeds у той же цели',
    async (_, renames, address) => {
      await pass();
      for (const rename of renames) await rename();
      write(
        `${CLAUDE}/s-1.jsonl`,
        human(0, 'раз') + work(1, 'готово') + human(2, 'ок'),
      );
      await pass();
      await settle();

      expect(await works(goalId)).toMatchObject([{ startedAt: START }]);
      expect(said).toEqual(['отдано: файлов 1, частей 1']);

      write(CONFIG, JSON.stringify({ url: intake.url, key: KEY, projects }));
      const out: string[] = [];
      const machine = {
        ...{ home: home().path, cwd: repo('polis'), now: () => now },
        log: (line: string) => out.push(line),
        fail: (line: string) => out.push(line),
        stdin: async () => '',
      };
      expect(await runClient(['work', 'Печь греет.'], machine)).toBe(0);
      expect(out.at(-1)).toBe(`записано: ${address}`);
      expect(await runClient(['deeds'], machine)).toBe(0);
      expect(out.at(-1)).toStartWith(`${address}\n${goalId.slice(0, 8)}  цель`);
    },
  );
});

it('сервис прежний, имён в списке не отдаёт — projects, work и deeds работают', async () => {
  const old = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      const { pathname } = new URL(request.url);
      const answered = await fetch(`${intake.url}${pathname}`, {
        method: request.method,
        headers: request.headers,
        body: request.method === 'GET' ? undefined : await request.bytes(),
      });
      if (pathname !== '/projects') return answered;
      const { ok, value } = (await answered.json()) as {
        ok: boolean;
        value: { names?: unknown }[];
      };
      return Response.json({ ok, value: value.map(({ names, ...it }) => it) });
    },
  });
  await act('projects', 'changeProject', { projectId, name: 'Полис' });
  const access = { url: old.url.origin, key: KEY };
  const say = async (project: string, ...args: string[]) => {
    const projects = { [repo('polis')]: project };
    await Bun.write(at(CONFIG), JSON.stringify({ ...access, projects }));
    const out: string[] = [];
    const code = await runClient(args, {
      ...{ home: home().path, cwd: repo('polis'), now: () => 0 },
      log: (line) => out.push(line),
      fail: (line) => out.push(line),
      stdin: async () => '',
    });
    return [code, ...out.join('\n').split('\n')];
  };

  expect(await say('u7/Полис', 'projects')).toContain(
    'u7/Полис (этот каталог)',
  );
  expect((await say('u7/Полис', 'work', 'Готово')).at(-1)).toBe(
    'записано: u7/Полис',
  );
  expect((await say('u7/Полис', 'deeds')).slice(0, 2)).toEqual([0, 'u7/Полис']);
  // Прежнего имени такой сервис не знает — как и до обновления клиента.
  expect((await say(PROJECT, 'work', 'Готово'))[0]).toBe(1);
  await old.stop(true);
});

it('проект передали другой компании — старый адрес неизвестен', async () => {
  await pass();
  const { polisId: other = '' } = await act('polis', 'registerPolis', {
    ...{ name: 'gis', leaderId: ANN, basis: 'так решили' },
  });
  const move = { projectId, polisId: other, reason: 'ведут они' };
  await act('projects', 'transferProject', move);
  write(`${CLAUDE}/s-1.jsonl`, human(0, 'раз') + work(1, 'готово'));

  await pass();

  expect(said).toContain(`нет проекта «${PROJECT}»: поправь настройку`);
});

describe('какие файлы берём', () => {
  it('менявшиеся раньше первого запуска не идут; изменился — с нуля; имени каталога проекта в телах нет', async () => {
    const old = human(0, 'давнее');
    write(`${CLAUDE}/s-1.jsonl`, old, now - 1);
    write(`${PI}/t_p-1.jsonl`, `${piHead('p-1', 0, '/w')}\n`, now - 1);
    await pass();
    expect(await later()).toEqual([]);

    const more = human(1, 'новое');
    write(`${CLAUDE}/s-1.jsonl`, more);

    expect(await later()).toMatchObject([{ from: 0, text: old + more }]);
    expect(bodies.join()).not.toContain('zxq');
  });

  it('по времени изменения, старые первыми; глубже положенного не ищем', async () => {
    await pass();
    write(`${CLAUDE}/a.jsonl`, human(0, 'поздняя'), now + 2000);
    write(`${CLAUDE}/b.jsonl`, human(1, 'ранняя'), now + 1000);
    write(`${CLAUDE}/a/deeper/c.jsonl`, human(2, 'глубже'));
    write(`${CLAUDE}/a/subagents/deeper/d.jsonl`, human(3, 'глубже'));
    write(`${PI}/deeper/t_e.jsonl`, human(4, 'глубже'));
    write(`${CLAUDE}/notes.txt`, 'не сессия\n');

    await pass();

    expect(sent.map(({ file }) => file)).toEqual(['b.jsonl', 'a.jsonl']);
  });
});

describe('отказ приёма', () => {
  const two = () => {
    write(`${CLAUDE}/s-1.jsonl`, human(0, WORDS), now);
    write(`${CLAUDE}/s-2.jsonl`, human(1, WORDS), now + 1000);
  };
  const files = () => sent.map(({ file }) => file);
  /** Словами приёма: отказ операции — JSON с кодом, отказ входа — текст. */
  const refusal = (status: number, code?: string) =>
    code
      ? Response.json({ ok: false, error: { code } }, { status })
      : new Response(`<html>${WORDS}</html>`, {
          status,
          // Переадресации клиент не следует: файлы сессий ушли бы по ней.
          headers: { location: '/elsewhere' },
        });
  const nothing = () => {
    const journal = said.join('\n');
    expect(journal).not.toContain(WORDS);
    expect(journal).not.toContain(KEY);
  };

  it('ключ неизвестен — один запрос и конец прохода', async () => {
    await pass();
    two();

    expect(await pass({ key: 'z'.repeat(43) })).toBe(false);

    expect(files()).toEqual(['s-1.jsonl']);
    expect(said).toEqual(['отказ 401 — проход прерван']);
    nothing();
  });

  it.each([
    [400, undefined],
    [413, undefined],
    [422, 'INPUT_VALIDATION'],
    [500, 'SERVER_INTERNAL'],
  ])('%i на первом файле — в журнал, второй ушёл', async (status, code) => {
    await pass();
    two();
    answer = ({ file }) =>
      file === 's-1.jsonl' ? refusal(status, code) : undefined;

    expect(await pass()).toBe(true);

    expect(files()).toEqual(['s-1.jsonl', 's-2.jsonl']);
    const why = [status, code].filter(Boolean).join(' ');
    expect(said).toEqual([
      `s-1.jsonl: отказ ${why}`,
      'отдано: файлов 1, частей 1',
    ]);
    nothing();
  });

  it.each([
    [200, undefined],
    [301, undefined],
    [409, 'DATA_BUSY'],
    [502, undefined],
  ])('%i — конец прохода, взятое раньше отмечено', async (status, code) => {
    await pass();
    two();
    write(`${CLAUDE}/s-3.jsonl`, human(2, 'три'), now + 2000);
    answer = ({ file }) =>
      file === 's-2.jsonl' ? refusal(status, code) : undefined;

    expect(await pass()).toBe(false);

    expect(files()).toEqual(['s-1.jsonl', 's-2.jsonl']);
    const why = [status, code].filter(Boolean).join(' ');
    expect(said).toEqual([
      `отказ ${why} — проход прерван`,
      'отдано: файлов 1, частей 1',
    ]);
    expect(Object.keys(JSON.parse(marks()).files)).toEqual([
      at(CLAUDE, 's-1.jsonl'),
    ]);
    nothing();
  });
});

describe('процессом', () => {
  const MAIN = join(import.meta.dir, '../../client/src/main.ts');
  const LIMIT_MS = 30_000;

  async function run(args: string[] = [], cwd = home().path) {
    const env = { PATH: process.env.PATH ?? '', HOME: home().path };
    const proc = Bun.spawn([MAIN, ...args], {
      env,
      cwd,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [out, err] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    return { code: await proc.exited, out, err };
  }
  const configure = async (text: string) => {
    await Bun.write(at(CONFIG), text);
  };
  const good = () => ({
    url: `http://127.0.0.1:${proxy.port}`,
    key: KEY,
    projects: { [repo('polis')]: PROJECT },
  });

  it(
    'негодная настройка — код 3 и причина без ключа',
    async () => {
      const cases: [string | undefined, string][] = [
        [undefined, 'нет файла'],
        [`{"key": "${KEY}",`, 'не JSON'],
        ['null', 'не JSON'],
        [JSON.stringify({ ...good(), url: undefined }), 'url'],
        [JSON.stringify({ ...good(), url: 'h.test' }), 'url'],
        [JSON.stringify({ ...good(), key: '' }), 'key'],
        [JSON.stringify({ ...good(), key: undefined }), 'key'],
        [JSON.stringify({ ...good(), key: 1 }), 'key'],
        ...[
          undefined,
          null,
          at('dev'),
          [at('dev')],
          { dev: PROJECT },
          { [at('dev')]: 1 },
          { [at('dev')]: ' ' },
        ].map((projects): [string, string] => [
          JSON.stringify({ ...good(), projects }),
          'projects',
        ]),
      ];
      for (const [text, reason] of cases) {
        if (text !== undefined) await configure(text);
        const { code, out, err } = await run();
        expect([text, code]).toEqual([text, 3]);
        expect(err).toStartWith('настройка: ');
        expect(err).toContain(reason);
        expect(out + err).not.toContain(KEY);
      }
    },
    LIMIT_MS,
  );

  it(
    'годная — код 0 и строка об отданном; приём не слушает — код 1',
    async () => {
      await configure(JSON.stringify(good()));
      expect(await run()).toEqual({ code: 0, out: '', err: '' });

      // Часы здесь настоящие: файл моложе первого запуска.
      write(`${CLAUDE}/s-1.jsonl`, human(0, WORDS), Date.now() + 1000);
      expect(await run()).toEqual({
        code: 0,
        out: 'отдано: файлов 1, частей 1\n',
        err: '',
      });

      write(`${CLAUDE}/s-1.jsonl`, human(1, WORDS), Date.now() + 1000);
      await proxy.stop(true);
      expect(await run()).toEqual({
        code: 1,
        out: 'нет связи — проход прерван\n',
        err: '',
      });
    },
    LIMIT_MS,
  );

  it(
    'работа из каталога внутри проекта — метка, ответ настоящего polis; без сети — тоже запись',
    async () => {
      await configure(JSON.stringify(good()));
      const cwd = join(repo('polis'), 'src');
      mkdirSync(cwd);
      const text = 'Кнопка "Войти"\nесть';

      const { code, out, err } = await run(['work', text], cwd);

      expect([code, err]).toEqual([0, '']);
      const [mark = '', ...rest] = out.split('\n');
      expect(mark).toStartWith('polis-work {"v":1,"at":');
      const { at: when, ...written } = JSON.parse(mark.slice(11));
      expect(Math.abs(Date.now() - when)).toBeLessThan(MINUTE);
      expect(written).toEqual({ v: 1, project: PROJECT, text });
      expect(rest).toEqual([`записано: ${PROJECT}`, '']);

      const wrong = await run(['work', text, '--project', 'завод'], cwd);
      expect(wrong).toEqual({
        code: 1,
        out: '',
        err: `нет проекта «завод»; есть: ${PROJECT}\n`,
      });

      await proxy.stop(true);
      const offline = await run(['work', text], cwd);
      expect(offline.code).toBe(0);
      expect(offline.out).toEndWith('polis не ответил, проверю позже\n');
    },
    LIMIT_MS,
  );

  it(
    'сбой на машине — код 1, без текста исключения',
    async () => {
      await configure(JSON.stringify(good()));
      write(MARKS, `{"${WORDS}`);

      expect(await run()).toEqual({
        code: 1,
        out: 'сбой — проход прерван\n',
        err: '',
      });
    },
    LIMIT_MS,
  );
});
