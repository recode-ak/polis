import { Database } from 'bun:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { App, FEED_OFF } from '@polis/assembly';
import { MemoryLogger, testUuid } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { RunnerCli } from './runner-cli';

export const ANN = testUuid('ann');
export const OLEG = testUuid('oleg');
export const MINUTE = 60_000;

/** Модель: помнит, что ей прислали; `answer` — чем отвечает. */
export class ModelServer {
  readonly asked: string[] = [];
  answer: (body: string) => object | undefined = () => undefined;
  private readonly server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      const body = await request.text();
      this.asked.push(body);
      const said = this.answer(body);
      if (!said) return new Response('', { status: 503 });
      const message = { content: JSON.stringify(said) };
      return Response.json({ choices: [{ message }] });
    },
  });

  get spec() {
    const url = `http://127.0.0.1:${this.server.port}/v1`;
    return { url, name: 'm-1', key: 'k' };
  }

  stop() {
    return this.server.stop(true);
  }
}

/** Строка файла Claude Code. */
export type Row = (start: number) => string;

let rows = 0;
const row =
  (minute: number, fields: object): Row =>
  (start) =>
    `${JSON.stringify({
      uuid: `строка-${rows++}`,
      timestamp: new Date(start + minute * MINUTE).toISOString(),
      cwd: '/w/polis',
      ...fields,
    })}\n`;

/** Реплика человека: с клавиатуры (`human`) или через канал (`channel`). */
export const human = (minute: number, content: string, kind = 'human') =>
  row(minute, { type: 'user', origin: { kind }, message: { content } });

/** Агент ответил и правил файл в `/w/<dir>`. */
export const agent = (minute: number, dir: string, text = 'готово') => {
  const input = { file_path: `/w/${dir}/a.ts` };
  const content = [
    { type: 'text', text },
    { type: 'tool_use', name: 'Edit', input },
  ];
  return row(minute, { type: 'assistant', message: { content } });
};

/**
 * polis на временном каталоге: каждая команда — новый процесс, часы — свои,
 * сессию подаёт с `kept` прошлого ответа: память о незаконченном ходе — одна
 * на процесс.
 */
export class SessionStand {
  readonly logger = new MemoryLogger();
  /** Чей каталог — по настройке машины. */
  dirs = ['polis', 'school'].map((name) => ({
    dir: `/w/${name}`,
    project: `u7/${name}`,
  }));
  private readonly kept = new Map<string, number>();

  constructor(
    private readonly dataDir: string,
    private readonly model: ModelServer,
    public now: number,
  ) {}

  /** Ответ операции или её отказ. */
  async call(operation: string, input: object, by?: string) {
    const path = join(this.dataDir, '..', `input-${crypto.randomUUID()}.json`);
    await Bun.write(path, JSON.stringify(input));
    const out = await this.run(
      ...['call', operation, '--input-file', path],
      ...(by ? ['--user', by] : []),
    );
    return JSON.parse(out);
  }

  /** Действие Анны, которое должно пройти. */
  async act(operation: string, input: object) {
    return done(await this.call(operation, input, ANN));
  }

  /** Чтение гостя, которое должно пройти. */
  async read(operation: string, input: object) {
    return done(await this.call(operation, input));
  }

  /** Разобрать и записать — по разу. */
  async jobs() {
    const res = JSON.parse(await this.run('jobs'));
    for (const { value } of Object.values(res) as { value?: object }[]) {
      if (!value || !('failed' in value) || value.failed !== 0) {
        throw new Error(JSON.stringify(res));
      }
    }
  }

  async project(polisId: string, name: string): Promise<string> {
    const input = { polisId, name, result: 'Работает', managerId: ANN };
    const { projectId } = await this.act('projects.createProject', input);
    return projectId;
  }

  /** Подаёт файл сессии до конца `text` — от места, где он принят. */
  async send(session: string, text: string, by = ANN) {
    const from = this.kept.get(session) ?? 0;
    const input = {
      ...{ agent: 'claude-code', session, file: `${session}.jsonl`, from },
      text: Buffer.from(text).subarray(from).toString(),
      projects: this.dirs,
    };
    const res = done(await this.call('artifacts.acceptSessionPart', input, by));
    this.kept.set(session, res.kept);
  }

  /** Сессия подана, затихла, разобрана и записана. */
  async settle(session: string, text: string, by = ANN) {
    await this.send(session, text, by);
    this.now += 15 * MINUTE;
    await this.send(session, text, by);
    await this.jobs();
  }

  /** Состояния из обеих баз, распакованные. */
  states(): string {
    return [
      ['artifacts.db', 'session'],
      ['labor.db', 'work'],
    ]
      .flatMap(([file = '', table]) => {
        const db = new Database(join(this.dataDir, file), { readonly: true });
        const saved = db.query(`SELECT state FROM ${table}`).all() as {
          state: Uint8Array<ArrayBuffer>;
        }[];
        db.close();
        return saved.map(({ state }) =>
          Bun.zstdDecompressSync(state).toString(),
        );
      })
      .join('\n');
  }

  /** Файлы каталога данных, журнал операций и лог. */
  leftovers(): string {
    const files = readdirSync(this.dataDir, {
      recursive: true,
      withFileTypes: true,
    })
      .filter((entry) => entry.isFile())
      .map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8'));
    return [...files, JSON.stringify(this.logger.records)].join('\n');
  }

  private async run(...argv: string[]): Promise<string> {
    const people = [
      person({ uuid: ANN, name: 'Анна', telegramId: 1001 }),
      person({ uuid: OLEG, name: 'Олег', telegramId: 1002 }),
    ];
    const app = new App(
      {
        mode: 'test',
        dataDir: this.dataDir,
        users: { people },
        model: this.model.spec,
      },
      { logger: this.logger, clock: () => this.now },
    );
    const out: string[] = [];
    await new RunnerCli(app).run(argv, {
      out: (line) => out.push(line),
      // Шины у стенда нет, и действия с вестью об этом предупреждают.
      err: (line) => line !== FEED_OFF && out.push(line),
    });
    return out.join('');
  }
}

const done = (res: { ok: boolean; value?: unknown }) => {
  if (!res.ok) throw new Error(JSON.stringify(res));
  // biome-ignore lint/suspicious/noExplicitAny: ответ — JSON команды, его форму проверяет тест
  return res.value as any;
};
