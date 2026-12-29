#!/usr/bin/env bun
/**
 * polis на машине человека. Без слова — один проход: отдаёт новое из файлов
 * сессий Claude Code и pi; смысла строк не знает, чистит и разбирает polis.
 * `work`, `projects` и `trap` — команды агента. Пакетов не берёт: только Bun и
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
/** Подсказку не просили: каждую упавшую команду она держит не дольше. */
const HINT_MS = 1500;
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
  polis trap --help
      Ошибки, на которые уже налетали: найти решение, записать своё.

Когда звать: дело закончено; берёшься за другое; перед сбросом беседы или
долгим ожиданием человека. Мелочь и ответ на вопрос записи не требуют.
Запись — сам вывод команды: зови её отдельно и вывод не обрезай (| tail).
Ошибся — повтори сразу: в споре верна последняя. Не тот проект — повтори тот же
текст с верным --project.`;

const TRAP_HELP = `polis trap — ошибки, на которые агенты уже налетали: симптом, причина, решение

  polis trap find 'bash: line 1: bun: command not found'
      Найти по дословному тексту ошибки, в одинарных кавычках.
  polis trap show K-20261229-7f3a
      Целиком: симптомы, причина, решение.
  polis trap add 'Что ломается' --symptom 'строка ошибки' --cause 'почему' --fix 'что сделать'
      Записать, когда разобрался. Симптомов — до десяти, каждый своим --symptom.
      --another                   похожая есть, но эта — другая
  polis trap edit K-20261229-7f3a --symptom 'ещё строка ошибки'
      Дополнить или исправить: --symptom добавляется, --title, --cause, --fix заменяют.
  polis trap stale K-20261229-7f3a --why 'починили в 1.5'
      Больше не верна: из поиска уйдёт. Поправишь — вернётся.

Записывай ошибку инструмента или окружения, на которой другой потеряет время, а
не свою опечатку. Видят все: имён, адресов и ключей не пиши.`;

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
  /** Вход хука. */
  readonly stdin: () => Promise<string>;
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

type Found = {
  readonly no: string;
  readonly title: string;
  readonly fix: string;
};
type Signed = { readonly by: { readonly name?: string }; readonly at: number };
type Trap = Found & {
  readonly symptoms: readonly string[];
  readonly cause: string;
  readonly recorded: Signed;
  readonly edited?: Signed;
  readonly outdated?: Signed & { readonly why: string };
  readonly opened: number;
};
type Cut = {
  readonly what: 'key' | 'token' | 'password';
  readonly count: number;
};
type TrapError = {
  readonly code: string;
  readonly payload?: {
    readonly similar?: readonly Found[];
    readonly issues?: readonly {
      readonly path?: string;
      readonly message: string;
    }[];
  };
};
/** Ответ polis или почему его нет. */
type Heard<T> =
  | { readonly value: T }
  | { readonly why: string; readonly error?: TrapError };

const CUT = { key: 'ключ', token: 'токен', password: 'пароль' };
/** Решение в списке; целиком — в `show`. */
const SHOWN_FIX = 600;

/** Вход хука `PostToolUseFailure` Claude Code; прочее не наше. */
type Failure = {
  readonly tool_name?: unknown;
  readonly tool_input?: { readonly command?: unknown };
  readonly error?: unknown;
  readonly session_id?: unknown;
};

/** Общая база ошибок: `polis trap`. */
class TrapDesk {
  constructor(private readonly spec: Machine & { readonly config: Config }) {}

  async run(command: TrapCommand): Promise<number> {
    switch (command.word) {
      case 'find':
        return this.find(command.text);
      case 'show':
        return this.show(command.no);
      case 'add':
        return this.add(command.said);
      case 'edit':
        return this.edit(command.no, command.said);
      case 'stale':
        return this.stale(command.no, command.why);
      case 'hint':
        return this.hint();
    }
  }

  private async find(text: string): Promise<number> {
    const heard = await this.ask<Found[]>('find', { text });
    if ('why' in heard) return this.refuse(heard.why);
    if (heard.value.length === 0) this.spec.log('ничего похожего');
    else this.spec.log(`${listOf(heard.value)}\n${WHOLE}`);
    return 0;
  }

  private async show(no: string): Promise<number> {
    const heard = await this.ask<Trap>('open', { no });
    if ('why' in heard) return this.refuse(heard.why);
    this.spec.log(whole(heard.value));
    return 0;
  }

  private async add(said: TrapWords & { another?: true }): Promise<number> {
    const heard = await this.ask<{ no: string; cut: Cut[] }>('record', said);
    if ('value' in heard) {
      return this.done(`записано: ${heard.value.no}`, heard.value.cut);
    }
    const similar = heard.error?.payload?.similar;
    const [nearest] = similar ?? [];
    if (!similar || !nearest) return this.notDone(heard);
    return this.refuse(
      [
        'не записано, похожая уже есть:',
        listOf(similar),
        `Та же — дополни: polis trap edit ${nearest.no} --symptom '…'`,
        'Другая — повтори с --another',
      ].join('\n'),
    );
  }

  private async edit(no: string, said: Partial<TrapWords>): Promise<number> {
    const heard = await this.ask<{ cut: Cut[] }>('edit', { no, ...said });
    if ('why' in heard) return this.notDone(heard);
    return this.done(`поправлено: ${no}`, heard.value.cut);
  }

  private async stale(no: string, why: string): Promise<number> {
    const heard = await this.ask<{ cut: Cut[] }>('outdate', { no, why });
    if ('why' in heard) return this.notDone(heard);
    return this.done(`из поиска убрана: ${no}`, heard.value.cut);
  }

  /**
   * Команда упала — решение само. Сомневается или сбоит — молчит: агент о
   * подсказке не просил.
   */
  private async hint(): Promise<number> {
    try {
      const failure = JSON.parse(await this.spec.stdin()) as Failure;
      const { tool_name, tool_input, error, session_id } = failure;
      if (tool_name !== 'Bash' || typeof error !== 'string') return 0;
      if (/\bpolis\s+trap\b/.test(String(tool_input?.command))) return 0;
      const text = errorLines(error).join('\n');
      if (!text) return 0;
      const heard = await this.ask<Found[]>(
        'find',
        { text, sure: true },
        HINT_MS,
      );
      if ('why' in heard) return 0;
      const fresh = await this.unseen(String(session_id), heard.value);
      if (fresh.length === 0) return 0;
      const additionalContext = [
        'polis: на похожую ошибку уже налетали:',
        listOf(fresh),
        `${WHOLE}. Не то — чини как обычно; решение неверно — polis trap edit или stale`,
      ].join('\n');
      const hookEventName = 'PostToolUseFailure';
      const hookSpecificOutput = { hookEventName, additionalContext };
      this.spec.log(JSON.stringify({ hookSpecificOutput }));
    } catch {
      // Вход не тот или отметки не записались: подсказки просто нет.
    }
    return 0;
  }

  /** Чего в этой сессии ещё не показывали; показанное запоминается. */
  private async unseen(session: string, found: Found[]): Promise<Found[]> {
    // Из id складывается путь: чужие знаки увели бы его в другой каталог.
    const name = session.replace(/[^\w-]/g, '_');
    const dir = join(this.spec.home, '.local/state/polis-client/hints');
    const file = Bun.file(join(dir, name));
    const seen = (await file.exists()) ? (await file.text()).split('\n') : [];
    const fresh = found.filter(({ no }) => !seen.includes(no));
    const all = [...seen, ...fresh.map(({ no }) => no)];
    if (fresh.length > 0) await Bun.write(file, all.join('\n'));
    return fresh;
  }

  private async ask<T>(
    action: string,
    input: object,
    ms = ASK_MS,
  ): Promise<Heard<T>> {
    const { url, key } = this.spec.config;
    let status: number;
    let said: string;
    try {
      const response = await fetch(`${url}/traps/${action}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${key}`,
          'content-encoding': 'gzip',
        },
        body: Bun.gzipSync(JSON.stringify(input)),
        redirect: 'manual',
        signal: AbortSignal.timeout(ms),
      });
      status = response.status;
      said = await response.text();
    } catch {
      return { why: 'нет связи с polis' };
    }
    try {
      const { ok, value, error } = JSON.parse(said);
      if (ok === true) return { value };
      if (error) return { why: whyOf(status, error), error };
    } catch {
      // Не JSON: отказ входа или страница nginx.
    }
    return { why: `polis ответил ${status}` };
  }

  private done(what: string, cut: readonly Cut[]): number {
    const items = cut.map((one) => `${CUT[one.what]} — ${one.count}`);
    const note = items.length > 0 ? `; вырезано: ${items.join(', ')}` : '';
    this.spec.log(`${what}${note}`);
    return 0;
  }

  /** Повтор безвреден: дошедшая запись ответит «похожая уже есть». */
  private notDone({ why, error }: { why: string; error?: TrapError }): number {
    return this.refuse(`${why}: не записано${error ? '' : ', повтори позже'}`);
  }

  private refuse(reason: string): number {
    this.spec.fail(reason);
    return 1;
  }
}

const WHOLE = 'Целиком: polis trap show <номер>';

const indent = (text: string) => text.replace(/^(?=.)/gm, '  ');

const listOf = (found: readonly Found[]): string =>
  found
    .map(({ no, title, fix }) => {
      const shown =
        fix.length > SHOWN_FIX ? `${fix.slice(0, SHOWN_FIX)}…` : fix;
      return `${no}  ${title}\n${indent(shown)}`;
    })
    .join('\n');

/** Ловушка целиком, как её читает агент. */
function whole(trap: Trap): string {
  const { no, title, symptoms, cause, fix } = trap;
  const { recorded, edited, outdated, opened } = trap;
  const signed = ({ by, at }: Signed) =>
    `${by.name ?? 'имя неизвестно'}, ${new Date(at).toISOString().slice(0, 10)}`;
  const lines = [
    `${no}  ${title}`,
    ...(outdated ? [`УСТАРЕЛА (${signed(outdated)}): ${outdated.why}`] : []),
    ...['Симптомы:', ...symptoms.map(indent)],
    ...['Причина:', indent(cause), 'Решение:', indent(fix)],
    `Записал: ${signed(recorded)}${edited ? `; правил: ${signed(edited)}` : ''}; открывали: ${opened}`,
  ];
  return lines.join('\n');
}

/** Причину негодного слова polis скрывает: в нём бывает секрет. */
const LIMITS =
  'пределы, знаков: симптом и заголовок — 500, причина и решение — 4000, поиск — 20 000';

/** Отказ polis словами; незнакомый — кодом. */
function whyOf(status: number, { code, payload }: TrapError): string {
  if (code === 'TRAP_NOT_FOUND') return 'нет ловушки с таким номером';
  if (code === 'TRAP_TOO_MANY_SYMPTOMS') {
    return 'симптомов стало бы больше десяти';
  }
  const issues = (payload?.issues ?? []).map(({ path, message }) =>
    path ? `${path} — ${message}` : message,
  );
  if (issues.length > 0) return `${issues.join('; ')} (${LIMITS})`;
  return `polis ответил ${status} ${code}`;
}

/** Признаки ошибки в строке вывода. */
const ERROR =
  /error|fail|fatal|denied|not found|cannot|can't|unable|invalid|exception|refused|timed? ?out|no such|unknown|unexpected|missing|ошибк|не найден|не удалось|невозможно|нет такого|отказ/i;
/** Строки обёрток и разведка «есть ли файл»: о причине не говорят. */
const NOISE = [
  /^Exit code \d+$/,
  /^error: script ".*" exited with code \d+$/,
  /^\d+ fail$/,
  /^Ran \d+ tests?/,
  /auto mode classifier/,
  /^(ls|cat|stat|head|tail|cd|wc|file|du): .*(No such file or directory|Нет такого файла или каталога)$/,
];
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, 'g');

/** До пяти первых разных строк ошибки, по 200 знаков; короче трёх слов — код или путь. */
function errorLines(output: string): string[] {
  const lines = output
    .split('\n')
    .map((raw) => raw.replace(ANSI, '').replace(/\s+/g, ' ').trim())
    .map((line) => line.slice(0, 200))
    .filter((line) => ERROR.test(line) && line.split(' ').length >= 3)
    .filter((line) => !NOISE.some((noise) => noise.test(line)));
  return [...new Set(lines)].slice(0, 5);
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

type TrapWords = {
  title: string;
  symptoms: string[];
  cause: string;
  fix: string;
};
type TrapCommand =
  | { word: 'find'; text: string }
  | { word: 'show'; no: string }
  | { word: 'add'; said: TrapWords & { another?: true } }
  | { word: 'edit'; no: string; said: Partial<TrapWords> }
  | { word: 'stale'; no: string; why: string }
  | { word: 'hint' };

type Command =
  | { word: 'help'; text: string }
  | { word: 'pass' | 'projects' }
  | { word: 'trap'; trap: TrapCommand }
  | { word: 'work'; said: Parameters<AgentDesk['work']>[0] };

/** Ключ команды, со значением через «=» или без. */
const KEY_ARG = /^(?:--(?:project|stage|blocker|help)(?:=|$)|-h$)/;

const TRAP_KEYS = ['title', 'symptom', 'cause', 'fix', 'why'] as const;
type TrapKey = (typeof TRAP_KEYS)[number];
/** Чужой ключ — отказ: молча отброшенные слова не вернуть. */
const KEYS_OF: Readonly<Record<string, readonly TrapKey[]>> = {
  show: [],
  add: ['symptom', 'cause', 'fix'],
  edit: ['title', 'symptom', 'cause', 'fix'],
  stale: ['why'],
};

/**
 * Слова `polis trap` или причина отказа. Разбор свой: `parseArgs` не берёт
 * значение с «-» впереди, а с него начинается и `-bash: …`.
 */
function readTrap([word, ...args]: readonly string[]): TrapCommand | string {
  // Весь остаток — текст ошибки: ключей у поиска нет.
  if (word === 'find') {
    const text = args.join(' ').trim();
    return text ? { word, text } : 'нужен текст ошибки';
  }
  if (word === 'hint') return { word };
  const keys = KEYS_OF[word ?? ''];
  if (!keys) return 'не разобрал команду';
  const said: Partial<Record<TrapKey, string[]>> = {};
  const words: string[] = [];
  let another: true | undefined;
  const queue = [...args];
  for (let arg = queue.shift(); arg !== undefined; arg = queue.shift()) {
    if (arg === '--another' && word === 'add') {
      another = true;
      continue;
    }
    const key = keys.find((one) => arg?.split('=')[0] === `--${one}`);
    if (!key) {
      if (arg.startsWith('--'))
        return `не разобрал «${arg}»: такого ключа тут нет`;
      words.push(arg);
      continue;
    }
    const value = arg.includes('=')
      ? arg.slice(arg.indexOf('=') + 1)
      : queue.shift();
    const isKey = TRAP_KEYS.some((one) => value === `--${one}`);
    if (!value?.trim() || isKey) return `у --${key} нет значения`;
    said[key] = [...(said[key] ?? []), value];
  }
  const [first, ...rest] = words;
  if (rest.length > 0) return `не разобрал «${rest[0]}»: слова — в кавычках`;
  const { symptom: symptoms } = said;
  const [title, cause, fix, why] = (
    ['title', 'cause', 'fix', 'why'] as const
  ).map((key) => said[key]?.at(-1));
  if (word === 'add') {
    if (!first?.trim()) return 'нужен заголовок: что ломается';
    if (!symptoms) return 'нужен --symptom: по нему ловушку найдут';
    if (!cause) return 'нужна --cause: почему ломается';
    if (!fix) return 'нужен --fix: что сделать';
    return { word, said: { title: first, symptoms, cause, fix, another } };
  }
  if (!first) return 'нужен номер ловушки, как K-20261229-7f3a';
  if (word === 'show') return { word, no: first };
  if (word === 'edit') {
    if (!(title || symptoms || cause || fix)) {
      return 'нужно хотя бы одно: --title, --symptom, --cause или --fix';
    }
    return { word, no: first, said: { title, symptoms, cause, fix } };
  }
  return why
    ? { word: 'stale', no: first, why }
    : 'нужно --why: почему больше не верна';
}

/** Что просят или отказ: причина и подсказка. */
function readCommand(args: readonly string[]): Command | string {
  if (args[0] !== 'trap') {
    const command = readWork(args);
    return typeof command === 'string' ? `${command}\n\n${HELP}` : command;
  }
  const isHelp =
    [undefined, 'help'].includes(args[1]) ||
    ['--help', '-h'].includes(args.at(-1) ?? '');
  if (isHelp) return { word: 'help', text: TRAP_HELP };
  const trap = readTrap(args.slice(1));
  return typeof trap === 'string'
    ? `${trap}\n\n${TRAP_HELP}`
    : { word: 'trap', trap };
}

/** Проход, запись о работе и список проектов. */
function readWork(args: readonly string[]): Command | string {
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
    if (values.help || word === 'help') return { word: 'help', text: HELP };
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
    fail(command);
    return 1;
  }
  if (command.word === 'help') {
    log(command.text);
    return 0;
  }
  const config = await readConfig(
    join(home, '.config/polis-client/config.json'),
  );
  if (typeof config === 'string') {
    // Хук молчит при любой беде: иначе агент видел бы её после каждой ошибки.
    if (command.word === 'trap' && command.trap.word === 'hint') return 0;
    fail(`настройка: ${config}`);
    return EXIT_CONFIG;
  }
  if (command.word === 'trap') {
    return new TrapDesk({ ...machine, config }).run(command.trap);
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
    stdin: () => Bun.stdin.text(),
  });
}
