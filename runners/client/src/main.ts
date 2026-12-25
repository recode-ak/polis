#!/usr/bin/env bun
/**
 * polis на машине человека. Без слова — один проход: отдаёт новое из файлов
 * сессий Claude Code и pi; смысла строк не знает, чистит и разбирает polis.
 * `work` и `projects` — команды агента. Пакетов не берёт: только Bun и
 * `node:*`. `process` — только здесь (ARC-09).
 * @see docs/guides/client.md
 */
import { rename, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

/** Строк в одной части, байт. */
const LIMIT = 8 * 1024 * 1024;
/** Столько после новых строк напоминаем о себе; polis закрывает ход за 15. */
const IDLE_MS = 20 * 60_000;
const TIMEOUT_MS = 60_000;
/** Агент ждать не должен: запись дойдёт и без ответа. */
const ASK_MS = 5000;
/** Отказ этой части: другие файлы он не держит. */
const SKIPPED = new Set([400, 413, 422, 500]);
const EXIT_CONFIG = 3;

const HELP = `polis — запись о работе для заказчика

  polis work "Войти можно и после перезапуска сервера. Готово, не выпущено."
      Дело закончено: одна-две фразы — что теперь можно и выпущено ли.
      Проект берётся по каталогу, часы и стадию подставит polis. Отличается:
      --project компания/проект   работа не того проекта, чей это каталог
      --stage 3                   идёт несколько стадий
      --blocker "Ждём доступ"     что мешает
  polis projects
      Открытые проекты и непринятые стадии.

Когда звать: дело закончено; берёшься за другое; перед сбросом беседы или
долгим ожиданием человека. Мелочь и ответ на вопрос записи не требуют.
Запись — сам вывод команды: зови её отдельно и вывод не обрезай (| tail).
Ошибся — повтори сразу: в споре верна последняя. Не тот проект — повтори тот же
текст с верным --project.`;

/** `projects`: полный путь каталога → «компания/проект». */
export type Config = {
  url: string;
  key: string;
  projects: Record<string, string>;
};

/** Что взято из файла: ответ приёма и когда пришли новые строки. */
type Mark = { kept: number; next: number; grownAt: number; idle?: true };
/** `since` — первый запуск; ключ файла — полный путь. */
type Marks = { since: number; files: Record<string, Mark> };

type Source = {
  readonly path: string;
  readonly agent: 'claude-code' | 'pi';
  readonly session: string;
};
type Reply = {
  readonly status: number;
  readonly value?: {
    readonly kept: number;
    readonly next: number;
    /** Имена, которых нет среди открытых проектов. */
    readonly unknown?: readonly string[];
  };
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
  /** О каких именах уже сказано: раз за проход. */
  private readonly unknown = new Set<string>();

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
    await this.checkDirs();
    let files = 0;
    let parts = 0;
    let done = true;
    for (const source of await this.sources(marks)) {
      const before = JSON.stringify(marks.files[source.path]);
      const given = await this.give(source, marks).catch(() => {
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
  private async give(source: Source, marks: Marks) {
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
      const reply = await this.send(source, mark.next, text);
      if (!reply) {
        log('нет связи — проход прерван');
        return { parts, stop: true };
      }
      const { status, value, error } = reply;
      if (status === 200 && value) {
        const { kept, next, unknown = [] } = value;
        this.warn(unknown);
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
  ): Promise<Reply | undefined> {
    const { url, key } = this.spec.config;
    const projects = Object.entries(this.spec.config.projects).map(
      ([dir, project]) => ({ dir, project }),
    );
    // У pi каталог запуска и начало сессии — только в первой строке файла.
    const head =
      agent === 'pi' ? (await linesFrom(path, 0))?.split('\n')[0] : undefined;
    const file = basename(path);
    const part = { agent, session, file, head, from, text, projects };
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

  private warn(unknown: readonly string[]): void {
    for (const name of unknown) {
      if (this.unknown.has(name)) continue;
      this.unknown.add(name);
      this.spec.log(`нет проекта «${name}»: поправь настройку`);
    }
  }

  /** Опечатка в пути молчала бы, а работа ушла бы как чужая. */
  private async checkDirs(): Promise<void> {
    for (const dir of Object.keys(this.spec.config.projects)) {
      const found = await stat(dir).catch(() => undefined);
      if (!found?.isDirectory()) {
        this.spec.log(`нет каталога ${dir}: поправь настройку`);
      }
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

/** Где и для кого идёт команда. */
export type Machine = {
  readonly home: string;
  readonly cwd: string;
  readonly now: () => number;
  readonly log: (line: string) => void;
  readonly fail: (line: string) => void;
};

type Stage = {
  readonly stage: number;
  readonly name: string;
  readonly state: 'next' | 'started' | 'submitted';
};
type Project = { readonly address: string; readonly stages: readonly Stage[] };

/** Открытые проекты или почему их списка нет. */
type Asked = { open: Project[]; why?: never } | { open?: never; why: string };

const STATES = { next: 'дальше', started: 'идёт', submitted: 'сдана' };

/**
 * Команды агента. Своей доставки у записи нет: метка в выводе ложится в файл
 * сессии, а его уносит проход.
 */
class AgentDesk {
  constructor(private readonly spec: Machine & { readonly config: Config }) {}

  async work(said: {
    text: string;
    project?: string;
    stage?: string;
    blocker?: string;
  }): Promise<number> {
    const { cwd, now, log } = this.spec;
    const { open, why } = await this.ask();
    const known = open?.map(({ address }) => address) ?? this.configured();
    const has = `есть: ${known.join(', ') || 'ни одного'}`;
    const wanted = said.project?.trim() ?? this.here();
    if (wanted === undefined) {
      return this.refuse(
        `каталог ${cwd} не записан за проектом: назови --project; ${has}`,
      );
    }
    // Без ответа polis имя проверит приём: слова терять незачем.
    const project =
      known.find((name) => isSame(name, wanted)) ?? (open ? '' : wanted);
    if (!project) return this.refuse(`нет проекта «${wanted}»; ${has}`);
    const stages = open?.find(({ address }) => address === project)?.stages;
    const { stage } = said;
    const named = stages?.find((one) => String(one.stage) === stage);
    if (stage !== undefined && !(stages ? named : /^[1-9]\d*$/.test(stage))) {
      const hint = stages
        ? `; есть: ${stages.map(titleOf).join(', ') || 'ни одной'}`
        : ': нужен номер';
      return this.refuse(`у ${project} нет стадии «${stage}»${hint}`);
    }
    // Что показано агенту, то и записано: polis судил бы по дню начала работы.
    const shown = named ? [named] : (stages?.filter(isRunning) ?? []);
    const [only] = shown.length === 1 ? shown : [];
    const mark = {
      v: 1,
      at: now(),
      project,
      explicit: said.project === undefined ? undefined : true,
      stage: only?.stage ?? (stage === undefined ? undefined : Number(stage)),
      text: said.text.trim(),
      blocker: said.blocker?.trim() || undefined,
    };
    log(`polis-work ${JSON.stringify(mark)}`);
    const place = stages
      ? placeOf(shown)
      : `${stage ? `, стадия ${stage}` : ''} — ${why}, проверю позже`;
    log(`записано: ${project}${place}`);
    return 0;
  }

  async projects(): Promise<number> {
    const { open, why } = await this.ask();
    if (!open) {
      const names = this.configured().join(', ') || 'ни одного';
      return this.refuse(`${why}; в настройке: ${names}`);
    }
    const here = this.here();
    for (const { address, stages } of open) {
      const own = here && isSame(here, address) ? ' (этот каталог)' : '';
      const plan = stages.map(
        (one) => `${titleOf(one)} — ${STATES[one.state]}`,
      );
      this.spec.log(
        `${address}${own}: ${plan.join(', ') || 'непринятых стадий нет'}`,
      );
    }
    return 0;
  }

  private async ask(): Promise<Asked> {
    const { url, key } = this.spec.config;
    try {
      const response = await fetch(`${url}/projects`, {
        headers: { authorization: `Bearer ${key}` },
        redirect: 'manual',
        signal: AbortSignal.timeout(ASK_MS),
      });
      const { status } = response;
      if (status !== 200) return { why: `polis ответил ${status}` };
      const { value } = (await response.json()) as { value?: Project[] };
      return value ? { open: value } : { why: 'polis ответил не списком' };
    } catch {
      return { why: 'polis не ответил' };
    }
  }

  /** Проект ближайшего внешнего каталога. */
  private here(): string | undefined {
    const { config, cwd } = this.spec;
    const [nearest] = Object.entries(config.projects)
      .filter(([dir]) => cwd === dir || cwd.startsWith(`${dir}/`))
      .sort(([a], [b]) => b.length - a.length);
    return nearest?.[1];
  }

  private configured(): string[] {
    return [...new Set(Object.values(this.spec.config.projects))];
  }

  private refuse(reason: string): number {
    this.spec.fail(reason);
    return 1;
  }
}

const titleOf = ({ stage, name }: Stage) => `${stage} «${name}»`;
const isRunning = ({ state }: Stage) => state === 'started';

/** Куда ляжет запись: не названа и идёт не одна — polis стадию не выберет. */
function placeOf(stages: readonly Stage[]): string {
  const titles = stages.map(titleOf).join(', ');
  if (stages.length === 1) return `, стадия ${titles}`;
  if (stages.length === 0) return ', без стадии';
  return `, без стадии — идут ${titles}: знаешь какая — повтори с --stage`;
}

/** Регистр и лишние пробелы имён не различают. */
function isSame(a: string, b: string): boolean {
  const key = (name: string) =>
    name.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
  return key(a) === key(b);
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

/** Настройка или причина, по которой она не годится; ключа в причине нет. */
async function readConfig(path: string): Promise<Config | string> {
  const file = Bun.file(path);
  if (!(await file.exists())) return `нет файла ${path}`;
  // Текст ошибки разбора не берём: в нём куски файла.
  const said = await file.json().catch(() => null);
  if (!said) return `не JSON: ${path}`;
  const { url, key, projects } = said;
  if (typeof url !== 'string' || !/^https?:\/\//.test(url)) {
    return 'url — нужен адрес http(s)';
  }
  if (typeof key !== 'string' || !key) return 'key — нужен ключ машины';
  const pairs = Object.entries(projects ?? {});
  const isPair = ([dir, project]: [string, unknown]) =>
    isAbsolute(dir) && typeof project === 'string' && project.trim();
  if (typeof projects !== 'object' || !projects || !pairs.every(isPair)) {
    return 'projects — нужны пары «полный путь каталога»: «компания/проект»';
  }
  // Без косой черты на конце: каталоги сравниваются как строки.
  const dirs = pairs.map(([dir, project]) => [resolve(dir), project]);
  return { url, key, projects: Object.fromEntries(dirs) };
}

type Command =
  | { word: 'help' | 'pass' | 'projects' }
  | { word: 'work'; said: Parameters<AgentDesk['work']>[0] };

/** Ключ команды, со значением через «=» или без. */
const KEY_ARG = /^(?:--(?:project|stage|blocker|help)(?:=|$)|-h$)/;

/** Что просят или причина отказа. */
function readCommand(args: readonly string[]): Command | string {
  if (args.length === 0) return { word: 'pass' };
  const text = { type: 'string' } as const;
  const help = { type: 'boolean', short: 'h' } as const;
  try {
    const { values, positionals } = parseArgs({
      args: [...args],
      options: { project: text, stage: text, blocker: text, help },
      allowPositionals: true,
    });
    const [word, said, ...rest] = positionals;
    if (values.help || word === 'help') return { word: 'help' };
    if (word === 'projects') return { word };
    if (word === 'work') {
      if (!said?.trim()) return 'нужен текст';
      if (rest.length > 0) return 'текст — в кавычках, одной строкой';
      const { project, stage, blocker } = values;
      return { word, said: { text: said, project, stage, blocker } };
    }
  } catch {
    // Текст исключения — английский: причину находим сами.
    const odd = args.find((arg) => arg.startsWith('-') && !KEY_ARG.test(arg));
    if (odd === undefined) return 'у ключа нет значения';
    return `не разобрал «${odd}»: такого ключа нет, а текст с «-» не начинай`;
  }
  return 'не разобрал команду';
}

/**
 * Код выхода: 0 — сделано, 1 — отказ или проход прерван, 3 — негодная
 * настройка.
 */
export async function run(
  args: readonly string[],
  machine: Machine,
): Promise<number> {
  const { home, now, log, fail } = machine;
  const command = readCommand(args);
  if (typeof command === 'string') {
    fail(`${command}\n\n${HELP}`);
    return 1;
  }
  if (command.word === 'help') {
    log(HELP);
    return 0;
  }
  const config = await readConfig(
    join(home, '.config/polis-client/config.json'),
  );
  if (typeof config === 'string') {
    fail(`настройка: ${config}`);
    return EXIT_CONFIG;
  }
  const desk = new AgentDesk({ ...machine, config });
  if (command.word === 'work') return desk.work(command.said);
  if (command.word === 'projects') return desk.projects();
  try {
    const client = new PolisClient({ config, home, now, log });
    return (await client.pass()) ? 0 : 1;
  } catch {
    // Без текста исключения: в нём бывают пути и куски файлов.
    log('сбой — проход прерван');
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = await run(process.argv.slice(2), {
    home: process.env.HOME ?? '',
    cwd: process.cwd(),
    now: Date.now,
    log: (line) => console.log(line),
    fail: (line) => console.error(line),
  });
}
