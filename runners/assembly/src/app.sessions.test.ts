import { Database } from 'bun:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GuestCaller, UserCaller } from 'dmg-core';
import {
  expectErr,
  expectOk,
  MemoryLogger,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';

// Приёмка насквозь: один сервис принимает много частей и помнит
// незаконченный ход; новый `App` — его перезапуск. Всё в файлах выдумано.

const ANN = testUuid('ann');
const MINUTE = 60_000;
const NOW = Date.UTC(2027, 0, 11, 9);
const START = NOW - 200 * MINUTE;
const MB = 1024 * 1024;

const dir = useTempDir('app-sessions-');
let now: number;
let app: App;
let logger: MemoryLogger;
let projectId: string;
let polisId: string;
let model: Bun.Server<undefined>;

const newApp = () =>
  new App(
    {
      mode: 'test',
      dataDir: dir().path,
      users: { people: [person({ uuid: ANN, name: 'Анна', telegramId: 1 })] },
      model: { url: `http://127.0.0.1:${model.port}`, name: 'm', key: 'k' },
    },
    { logger, clock: () => now },
  );
const send = (module: string, uc: string, input: object) =>
  app.dispatchByName(
    module,
    { uc, input },
    new UserCaller({ uuid: ANN }),
    testTrace(),
  );
const act = async (module: string, uc: string, input: object) =>
  expectOk(await send(module, uc, input)) as Record<string, string>;

beforeEach(async () => {
  logger = new MemoryLogger();
  now = NOW;
  model = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => {
      const content = JSON.stringify({ topic: 'Вход', phrase: 'Войти можно' });
      return Response.json({ choices: [{ message: { content } }] });
    },
  });
  app = newApp();
  ({ polisId = '' } = await act('polis', 'registerPolis', {
    name: 'u7',
    leaderId: ANN,
    basis: 'так решили',
  }));
  const plan = { polisId, name: 'polis', result: 'Есть', managerId: ANN };
  ({ projectId = '' } = await act('projects', 'createProject', plan));
});
afterEach(() => model.stop(true));

let rows = 0;
const row = (minute: number, fields: object) =>
  `${JSON.stringify({
    uuid: `строка-${rows++}`,
    timestamp: new Date(START + minute * MINUTE).toISOString(),
    cwd: '/w/polis',
    ...fields,
  })}\n`;
const human = (minute: number, content: string) =>
  row(minute, {
    type: 'user',
    origin: { kind: 'human' },
    message: { content },
  });
const agent = (minute: number, text: string, repo = 'polis') => {
  const input = { file_path: `/w/${repo}/a.ts` };
  const edit = { type: 'tool_use', name: 'Edit', input };
  const content = [{ type: 'text', text }, edit];
  return row(minute, { type: 'assistant', message: { content } });
};
/** Заголовок pi: каталог запуска — над проектом, а проект виден по пути. */
const piHead = (session: string) => {
  const timestamp = new Date(START).toISOString();
  const header = { type: 'session', version: 3, id: session, timestamp };
  return `${JSON.stringify({ ...header, cwd: '/w' })}\n`;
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

/** Вывод инструмента: столько мегабайт. */
const output = (minute: number, size: number) => {
  const content = [{ type: 'tool_result', content: 'я'.repeat(size * MB) }];
  return row(minute, { type: 'user', message: { content } });
};

type Marks = { kept: number; next: number };
type Taken = Marks & { turns: { count: number }[]; dropped: { known: number } };

/** Файл на машине человека и клиент, который шлёт только новое. */
class Client {
  next = 0;

  constructor(
    readonly session: string,
    readonly file = `${session}.jsonl`,
    readonly agent = 'claude-code',
    readonly head?: string,
  ) {}

  part(text: string, from = this.next) {
    const projects = [{ dir: '/w/polis', project: 'u7/polis' }];
    const { agent, session, file, head } = this;
    return send('artifacts', 'acceptSessionPart', {
      ...{ agent, session, file, head, from, text, projects },
    });
  }

  async send(text = '', from = this.next): Promise<Taken> {
    const taken = expectOk(await this.part(text, from)) as Taken;
    this.next = taken.next;
    return taken;
  }
}

const works = async () => {
  const command = { uc: 'listWork', input: { projectId } };
  const listed = await app.dispatchByName(
    'labor',
    command,
    new GuestCaller(),
    testTrace(),
  );
  return expectOk(listed) as { startedAt: number; endedAt: number }[];
};

type Saved = {
  files: { file: string; kept: number; seen: object; projectId?: string }[];
  turns: { line: string; reply?: { text: string }; answers: string[] }[];
};
/** Сессии, какими их видит другой процесс: с диска. */
const saved = (): Saved[] => {
  const db = new Database(dir().file('artifacts.db'), { readonly: true });
  const found = db.query('SELECT state FROM session').all() as {
    state: Uint8Array<ArrayBuffer>;
  }[];
  db.close();
  return found.map(({ state }) =>
    JSON.parse(Bun.zstdDecompressSync(state).toString()),
  );
};

describe('приём любой сессии', () => {
  it('копия сессии не даёт второй записи, её новый ход — даёт', async () => {
    const history = human(0, 'почини вход') + agent(1, 'починил');
    await new Client('s-1').send(history + human(2, 'спасибо'));
    now += 30 * MINUTE;
    await app.runJobs();
    expect(await works()).toHaveLength(1);

    const copy = new Client('s-2');
    const taken = await copy.send(history + human(4, 'а теперь меню'));
    expect(taken).toMatchObject({ turns: [], dropped: { known: 1 } });
    now += 30 * MINUTE;
    await app.runJobs();
    expect(await works()).toHaveLength(1);

    await copy.send(agent(5, 'сделал') + human(6, 'и всё'));
    now += 30 * MINUTE;
    await app.runJobs();
    const [last, ...others] = await works();
    expect(others).toHaveLength(1);
    expect(last?.startedAt).toBe(START + 4 * MINUTE);
  });

  it('сессия pi — одна запись; копия с новым заголовком второй не даёт', async () => {
    const client = new Client('p-1', 'p-1.jsonl', 'pi', piHead('p-1'));
    const history = piHuman(0, 'почини вход') + piEdit(1, 'polis/a.ts');
    await client.send(piHead('p-1') + history);
    const thanks = piHuman(2, 'спасибо');
    await client.send(thanks);
    now += 30 * MINUTE;
    await app.runJobs();
    const work = { agent: 'pi', startedAt: START, endedAt: START + MINUTE };
    expect(await works()).toMatchObject([work]);

    const copy = new Client('p-2', 'p-2.jsonl', 'pi', piHead('p-2'));
    const taken = await copy.send(piHead('p-2') + history + thanks);
    expect(taken).toMatchObject({ turns: [], dropped: { known: 1 } });
    now += 30 * MINUTE;
    await app.runJobs();
    expect(await works()).toMatchObject([work]);
  });

  it('копия чужой сессии pi в каталог проекта: чужих ходов и слов нет', async () => {
    const words = 'чужая-история-7d3';
    const history =
      piHuman(0, words) + piEdit(1, 'src/a.ts') + piHuman(2, words);
    // Заголовок копии моложе истории, а каталог в нём — уже проекта.
    const header = JSON.parse(piHead('p-9'));
    const timestamp = new Date(START + 9 * MINUTE).toISOString();
    const head = JSON.stringify({ ...header, timestamp, cwd: '/w/polis' });
    const copy = new Client('p-9', 'p-9.jsonl', 'pi', `${head}\n`);
    const taken = await copy.send(`${head}\n${history}`);
    expect(taken).toMatchObject({ turns: [], dropped: { known: 0 } });
    now += 30 * MINUTE;
    await copy.send();
    await app.runJobs();
    expect(await works()).toEqual([]);
    expect(JSON.stringify(saved())).not.toContain(words);
  });

  it('ход на 40 МБ частями до 8 МБ — один ход', async () => {
    const client = new Client('s-1');
    await client.send(human(0, 'начни') + agent(1, 'первое'));
    // Буква — два байта: в части 7 МБ.
    for (let i = 0; i < 6; i++) {
      const { kept } = await client.send(output(2 + i, 3.5));
      expect(kept).toBe(0);
    }
    expect(client.next).toBeGreaterThan(40 * MB);
    const { kept } = await client.send(agent(9, 'последнее') + human(10, 'ок'));
    expect(kept).toBeGreaterThan(40 * MB);
    const [{ turns } = { turns: [] }] = saved();
    expect(turns.map(({ reply, answers }) => [reply?.text, answers])).toEqual([
      ['начни', ['первое', 'последнее']],
    ]);
  });

  it('цель стала проектом посреди сессии — она продолжается, записи у того же дела', async () => {
    const client = new Client('s-1');
    await client.send(human(0, 'почини вход') + agent(1, 'начал'));
    const team = {
      ...{ parentId: polisId, kind: 'project', name: 'Команда' },
      ...{ leaderId: ANN, basis: 'так решили' },
    };
    const own = await act('polis', 'foundPolis', team);
    const given = { projectId, ownPolisId: own.polisId, reason: 'выросла' };
    await act('projects', 'giveOwnPolis', given);

    await client.send(agent(2, 'кончил') + human(3, 'спасибо'));
    now += 30 * MINUTE;
    await app.runJobs();

    expect(await works()).toMatchObject([
      { startedAt: START, endedAt: START + 2 * MINUTE },
    ]);
    await client.send(human(40, 'ещё меню') + agent(41, 'готово'));
    await client.send(human(42, 'всё'));
    now += 60 * MINUTE;
    await app.runJobs();
    expect(await works()).toHaveLength(2);
  });

  it('одни пустые напоминания: движение не сдвинуто, через 15 минут ход закрыт', async () => {
    const client = new Client('s-1');
    const { next } = await client.send(human(0, 'сделай') + agent(1, 'готово'));
    for (const minute of [5, 10]) {
      now = NOW + minute * MINUTE;
      expect((await client.send()).kept).toBe(0);
    }
    now = NOW + 15 * MINUTE;
    expect(await client.send()).toMatchObject({ kept: next, next });
    const [session] = saved();
    expect(session?.turns).toHaveLength(1);
    expect(session?.files[0]?.seen).toEqual({ to: next, at: NOW });
  });

  it('перезапуск посреди хода: next возвращается к kept, итог тот же', async () => {
    const client = new Client('s-1');
    const first = human(0, 'раз') + agent(1, 'раз готово');
    const begun = human(2, 'два') + agent(3, 'начал');
    const { kept, next } = await client.send(first + begun);
    expect(kept).toBe(Buffer.byteLength(first));

    app = newApp();
    const more = agent(4, 'продолжил');
    const refused = await client.part(more);
    expect(expectErr(refused, 'SESSION_WRONG_FROM').payload).toEqual({
      kept,
      next: kept,
    });
    const again = await client.send(begun + more, kept);
    expect(again).toMatchObject({
      kept,
      next: next + Buffer.byteLength(more),
    });
    await client.send(agent(5, 'кончил') + human(6, 'спасибо'));
    const [{ turns } = { turns: [] }] = saved();
    expect(turns.map(({ reply, answers }) => [reply?.text, answers])).toEqual([
      ['раз', ['раз готово']],
      ['два', ['начал', 'продолжил', 'кончил']],
    ]);
  });

  it('ход идёт третий час: сводка из другого процесса — «идёт сейчас»', async () => {
    const client = new Client('s-1');
    // Часы машины и сервера одни: строка пишется, когда уходит.
    const minuteOf = () => (now - START) / MINUTE;
    await client.send(human(minuteOf(), 'начни'));
    for (let minute = 10; minute <= 150; minute += 10) {
      now = NOW + minute * MINUTE;
      const { kept } = await client.send(agent(minuteOf(), 'ещё шаг'));
      expect(kept).toBe(0);
    }
    const other = newApp();
    const live = async () => {
      const input = { projectId, from: START, to: now + 1 };
      const command = { uc: 'getProjectWork', input };
      const caller = new GuestCaller();
      return expectOk(
        await other.dispatchByName('labor', command, caller, testTrace()),
      );
    };
    expect(await live()).toMatchObject({ running: true, movedAt: now });
    now += 16 * MINUTE;
    expect(await live()).toMatchObject({ running: false });
  });

  it('пока помощник работает, сессия не затихла; затихла — одна запись на обоих', async () => {
    const main = new Client('s-1');
    const helper = new Client('s-1', 'agent-1.jsonl');
    await main.send(human(0, 'проверь') + agent(1, 'позвал помощника'));
    // Поручение помощнику — строка `user` без источника: не реплика.
    const order = { type: 'user', message: { content: 'поручение-6e1' } };
    await helper.send(row(2, order));
    for (let minute = 5; minute <= 60; minute += 5) {
      now = NOW + minute * MINUTE;
      await main.send();
      await helper.send(agent(minute, `шаг ${minute}`));
      await app.runJobs();
      expect(await works()).toEqual([]);
    }
    for (let minute = 65; minute <= 75; minute += 5) {
      now = NOW + minute * MINUTE;
      await helper.send();
    }
    await app.runJobs();
    expect(await works()).toMatchObject([
      { startedAt: START, endedAt: START + 60 * MINUTE },
    ]);
    const [session, ...others] = saved();
    expect(others).toEqual([]);
    const [mine, theirs] = session?.turns ?? [];
    expect([mine?.reply?.text, theirs?.reply]).toEqual(['проверь', undefined]);
    expect(theirs?.answers).toHaveLength(12);
    expect(JSON.stringify(session)).not.toContain('поручение-6e1');
  });

  it('незаконченного хода нет ни в базе, ни в журнале, ни в логе, а движение видно', async () => {
    const words = 'слова-ничейного-хода-4c7';
    // У pi в `head` — полный путь каталога: в журнал не идёт и он.
    const launch = '/w/каталог-из-head-9b2';
    const head = JSON.stringify({ type: 'session', cwd: launch });
    const client = new Client('s-1', 's-1.jsonl', 'claude-code', head);
    const { next } = await client.send(human(0, words) + agent(1, words));
    now += 5 * MINUTE;
    const more = await client.send(agent(2, words, 'alien'));
    // Отказ слов тоже не называет.
    expectErr(await client.part(agent(3, words), 1), 'SESSION_WRONG_FROM');

    const [session] = saved();
    expect(session?.turns).toEqual([]);
    expect(session?.files).toEqual([
      {
        file: 's-1.jsonl',
        kept: 0,
        seen: { to: more.next, at: now },
        projectId,
      },
    ]);
    expect(more.next).toBeGreaterThan(next);

    const paths = readdirSync(dir().path, {
      recursive: true,
      withFileTypes: true,
    })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name));
    const places = [
      JSON.stringify(saved()),
      JSON.stringify(logger.records),
      ...paths.map((path) => readFileSync(path, 'latin1')),
    ].join('\n');
    // Поиск видит то, что быть должно.
    expect(places).toContain('acceptSessionPart');
    for (const word of [words, launch]) {
      expect(places).not.toContain(word);
      expect(places).not.toContain(Buffer.from(word).toString('latin1'));
    }
  });
});
