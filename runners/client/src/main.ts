#!/usr/bin/env bun
/**
 * Клиент polis на машине человека: один проход отдаёт новое из файлов сессий
 * Claude Code и pi. Смысла строк не знает, чистит и разбирает polis. Пакетов
 * не берёт: только Bun и `node:*`. `process` — только здесь (ARC-09).
 * @see docs/guides/client.md
 */
import { readdir, rename, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';

/** Строк в одной части, байт. */
const LIMIT = 8 * 1024 * 1024;
/** Столько после новых строк напоминаем о себе; polis закрывает ход за 15. */
const IDLE_MS = 20 * 60_000;
const TIMEOUT_MS = 60_000;
const MAX_REPOS = 200;
const MAX_ADDRESS = 300;
/** Отказ этой части: другие файлы он не держит. */
const SKIPPED = new Set([400, 413, 422, 500]);
const EXIT_CONFIG = 3;

export type Config = { url: string; key: string; repos: string[] };

/** Что взято из файла: ответ приёма и когда пришли новые строки. */
type Mark = { kept: number; next: number; grownAt: number; idle?: true };
/** `since` — первый запуск; ключ файла — полный путь. */
type Marks = { since: number; files: Record<string, Mark> };

type Source = {
  readonly path: string;
  readonly agent: 'claude-code' | 'pi';
  readonly session: string;
};
type Repo = { readonly dir: string; readonly repo: string };
type Reply = {
  readonly status: number;
  readonly value?: { readonly kept: number; readonly next: number };
  readonly error?: {
    readonly code: string;
    readonly payload?: { readonly kept: number; readonly next: number };
  };
};

const PLACES = [
  {
    agent: 'claude-code',
    dir: '.claude/projects',
    pattern: '*/*.jsonl',
    session: (path: string) => basename(path, '.jsonl'),
  },
  {
    agent: 'claude-code',
    dir: '.claude/projects',
    pattern: '*/*/subagents/*.jsonl',
    session: (path: string) => basename(dirname(dirname(path))),
  },
  {
    agent: 'pi',
    dir: '.pi/agent/sessions',
    pattern: '*/*.jsonl',
    session: (path: string) => basename(path, '.jsonl').split('_').at(-1) ?? '',
  },
] as const;

export class PolisClient {
  private readonly marksPath: string;
  /** Чем оказался хост адреса: на имя — один вопрос за запуск. */
  private readonly hosts: Record<string, Promise<string | undefined>> = {};

  constructor(
    private readonly spec: {
      config: Config;
      home: string;
      now: () => number;
      log: (line: string) => void;
    },
  ) {
    this.marksPath = join(spec.home, '.local/state/polis-client/marks.json');
  }

  /** false — проход прерван. */
  async pass(): Promise<boolean> {
    const marks = await this.load();
    const repos = await this.repos();
    let files = 0;
    let parts = 0;
    let done = true;
    for (const source of await this.sources(marks)) {
      const before = JSON.stringify(marks.files[source.path]);
      const given = await this.give(source, marks, repos).catch(() => {
        // Один файл не держит остальные; текст исключения не берём.
        this.spec.log(`${basename(source.path)}: не прочесть`);
        return { parts: 0, stop: false };
      });
      if (JSON.stringify(marks.files[source.path]) !== before) {
        await this.save(marks);
      }
      parts += given.parts;
      if (given.parts > 0) files++;
      if (given.stop) {
        done = false;
        break;
      }
    }
    if (parts > 0) this.spec.log(`отдано: файлов ${files}, частей ${parts}`);
    return done;
  }

  /** Отдаёт один файл; `stop` — приёму сейчас не до нас. */
  private async give(source: Source, marks: Marks, repos: readonly Repo[]) {
    const { now, log } = this.spec;
    const file = basename(source.path);
    let mark = marks.files[source.path] ?? { kept: 0, next: 0, grownAt: now() };
    let parts = 0;
    /** Прошлый ответ: не с того байта. */
    let missed = false;
    for (;;) {
      const lines = await linesFrom(source.path, mark.next);
      if (lines === undefined) log(`${file}: строка длиннее предела`);
      // Дальше длинной строки не уйти, но ход перед ней закрыть надо.
      const text = lines ?? '';
      // Новых строк нет: напоминаем раз, и только пока ход не закрыт.
      if (!text && (parts > 0 || mark.idle || mark.kept >= mark.next)) break;
      const reply = await this.send(source, mark.next, text, repos);
      if (!reply) {
        log('нет связи — проход прерван');
        return { parts, stop: true };
      }
      const { status, value, error } = reply;
      if (status === 200 && value) {
        const { kept, next } = value;
        const grownAt = text ? now() : mark.grownAt;
        const idle = kept < next && now() - grownAt >= IDLE_MS;
        mark = { kept, next, grownAt, ...(idle && { idle: true as const }) };
        marks.files[source.path] = mark;
        missed = false;
        if (!text) break;
        parts++;
        continue;
      }
      const isWrongFrom = error?.code === 'SESSION_WRONG_FROM';
      if (isWrongFrom && !missed && error.payload) {
        // У polis не то, что мы помним: срок напоминаний — заново.
        const { kept, next } = error.payload;
        mark = { kept, next, grownAt: now() };
        marks.files[source.path] = mark;
        missed = true;
        continue;
      }
      const why = `отказ ${status}${error ? ` ${error.code}` : ''}`;
      if (isWrongFrom || SKIPPED.has(status)) {
        log(`${file}: ${why}`);
        break;
      }
      log(`${why} — проход прерван`);
      return { parts, stop: true };
    }
    return { parts, stop: false };
  }

  /** Нет ответа — `undefined`. */
  private async send(
    { path, agent, session }: Source,
    from: number,
    text: string,
    repos: readonly Repo[],
  ): Promise<Reply | undefined> {
    const { url, key } = this.spec.config;
    // У pi каталог запуска и начало сессии — только в первой строке файла.
    const head =
      agent === 'pi' ? (await linesFrom(path, 0))?.split('\n')[0] : undefined;
    const file = basename(path);
    const part = { agent, session, file, head, from, text, repos };
    let status: number;
    let said: string;
    try {
      const response = await fetch(`${url}/session-parts`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${key}`,
          'content-encoding': 'gzip',
        },
        body: Bun.gzipSync(JSON.stringify(part)),
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = response.status;
      said = await response.text();
    } catch {
      return undefined;
    }
    try {
      return { ...JSON.parse(said), status };
    } catch {
      // Не JSON (страница nginx): смотрим только статус.
      return { status };
    }
  }

  /** Файлы с отметкой и новые с первого запуска; старые по времени первыми. */
  private async sources(marks: Marks): Promise<Source[]> {
    const found: (Source & { readonly at: number })[] = [];
    for (const { agent, dir, pattern, session } of PLACES) {
      const cwd = join(this.spec.home, dir);
      const scan = new Bun.Glob(pattern).scan({ cwd, absolute: true });
      // Каталога агента нет — и файлов нет.
      for (const path of await Array.fromAsync(scan).catch(() => [])) {
        const at = (await stat(path)).mtimeMs;
        if (marks.files[path] || at >= marks.since) {
          found.push({ path, agent, session: session(path), at });
        }
      }
    }
    return found.sort((a, b) => a.at - b.at);
  }

  private async repos(): Promise<Repo[]> {
    const found = await Promise.all(this.spec.config.repos.map(repoDirs));
    const dirs = found.flat().sort();
    if (dirs.length > MAX_REPOS) {
      this.spec.log(
        `репозиториев больше ${MAX_REPOS}: отданы первые ${MAX_REPOS}`,
      );
    }
    const repos: Repo[] = [];
    for (const dir of dirs.slice(0, MAX_REPOS)) {
      repos.push({ dir, repo: await this.origin(dir) });
    }
    return repos;
  }

  /** Адрес репозитория; нет его или длиннее предела — пустая строка. */
  private async origin(dir: string): Promise<string> {
    // `--git-dir`, а не `-C`: тот на битом `.git` нашёл бы репозиторий выше.
    const git = Bun.spawn(
      ['git', `--git-dir=${join(dir, '.git')}`, 'remote', 'get-url', 'origin'],
      {
        env: { ...process.env, HOME: this.spec.home },
        stdout: 'pipe',
        stderr: 'ignore',
      },
    );
    const said = await git.stdout.text();
    const repo = await this.realHost(cleanOrigin(said.trim()));
    return repo.length > MAX_ADDRESS ? '' : repo;
  }

  /**
   * Псевдоним из настройки ssh — его хостом: имя этой машины polis чужое. У
   * вида scp без логина логин — `git`, как и у остальных.
   */
  private async realHost(repo: string): Promise<string> {
    const [, start = '', name, rest = ''] =
      /^(ssh:\/\/|git@|(?=[^/:]+:(?!\/\/)))(\w[\w.-]*)(.*)$/s.exec(repo) ?? [];
    if (!name) return repo;
    this.hosts[name] ??= this.sshHost(name);
    return `${start || 'git@'}${(await this.hosts[name]) || name}${rest}`;
  }

  /** `ssh -G` читает настройку, как при подключении, но в сеть не ходит. Нет ssh — пусто. */
  private async sshHost(name: string): Promise<string | undefined> {
    const config = join(this.spec.home, '.ssh/config');
    if (!(await Bun.file(config).exists())) return undefined;
    try {
      const ssh = Bun.spawn(['ssh', '-G', '-F', config, '--', name], {
        stdout: 'pipe',
        stderr: 'ignore',
      });
      return /^hostname (.+)$/m.exec(await ssh.stdout.text())?.[1];
    } catch {
      return undefined;
    }
  }

  private async load(): Promise<Marks> {
    const file = Bun.file(this.marksPath);
    if (await file.exists()) return file.json();
    const marks = { since: this.spec.now(), files: {} };
    await this.save(marks);
    return marks;
  }

  /** Рядом и переименованием: обрыв не оставит половину. */
  private async save(marks: Marks): Promise<void> {
    await Bun.write(`${this.marksPath}.new`, JSON.stringify(marks));
    await rename(`${this.marksPath}.new`, this.marksPath);
  }
}

/** Адрес без логина, пароля, токена, `?` и `#`; у вида scp логин — `git`. */
export function cleanOrigin(origin: string): string {
  const [, scheme = '', rest = ''] =
    /^([a-z][a-z\d+.-]*:\/\/)?(.*)$/is.exec(origin) ?? [];
  const slash = rest.indexOf('/');
  const at = rest.lastIndexOf('@', slash < 0 ? rest.length : slash);
  const login = at < 0 || scheme ? '' : 'git@';
  return `${scheme}${login}${rest.slice(at + 1)}`.replace(/[?#].*/s, '');
}

/**
 * Целые строки файла с байта `from`, не больше предела; `undefined` — первая
 * же строка длиннее.
 */
async function linesFrom(
  path: string,
  from: number,
): Promise<string | undefined> {
  const bytes = await Bun.file(path)
    .slice(from, from + LIMIT)
    .bytes();
  const end = bytes.lastIndexOf('\n'.charCodeAt(0)) + 1;
  if (end === 0 && bytes.length === LIMIT) return undefined;
  return new TextDecoder().decode(bytes.subarray(0, end));
}

/** Репозитории каталога, и вложенные тоже. Символьные ссылки не идут. */
async function repoDirs(dir: string): Promise<string[]> {
  // Чего не прочесть, того нет: один чужой каталог не держит остальные.
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const inner = await Promise.all(
    entries
      .filter(
        (entry) =>
          entry.isDirectory() &&
          entry.name !== 'node_modules' &&
          !entry.name.startsWith('.'),
      )
      .map((entry) => repoDirs(join(dir, entry.name))),
  );
  const own = entries.some(({ name }) => name === '.git') ? [dir] : [];
  return [...own, ...inner.flat()];
}

/** Настройка или причина, по которой она не годится; ключа в причине нет. */
async function readConfig(path: string): Promise<Config | string> {
  const file = Bun.file(path);
  if (!(await file.exists())) return `нет файла ${path}`;
  // Текст ошибки разбора не берём: в нём куски файла.
  const said = await file.json().catch(() => null);
  if (!said) return `не JSON: ${path}`;
  const { url, key, repos } = said;
  if (typeof url !== 'string' || !/^https?:\/\//.test(url)) {
    return 'url — нужен адрес http(s)';
  }
  if (typeof key !== 'string' || !key) return 'key — нужен ключ машины';
  const isFull = (dir: unknown) => typeof dir === 'string' && isAbsolute(dir);
  if (!Array.isArray(repos) || !repos.every(isFull)) {
    return 'repos — нужны полные пути каталогов';
  }
  // Опечатка молчала бы, а работа ушла бы как чужая и не вернулась.
  for (const dir of repos) {
    const found = await stat(dir).catch(() => undefined);
    if (!found?.isDirectory()) return `repos — нет каталога ${dir}`;
  }
  return { url, key, repos };
}

/** Код выхода: 0 — прошёл, 1 — проход прерван, 3 — негодная настройка. */
async function run(home: string): Promise<number> {
  const config = await readConfig(
    join(home, '.config/polis-client/config.json'),
  );
  if (typeof config === 'string') {
    console.error(`настройка: ${config}`);
    return EXIT_CONFIG;
  }
  const log = (line: string) => console.log(line);
  const client = new PolisClient({ config, home, now: Date.now, log });
  try {
    return (await client.pass()) ? 0 : 1;
  } catch {
    // Без текста исключения: в нём бывают пути и куски файлов.
    log('сбой — проход прерван');
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = await run(process.env.HOME ?? '');
}
