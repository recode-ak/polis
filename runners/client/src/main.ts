#!/usr/bin/env bun
/**
 * polis на машине человека. Без слова — один проход: отдаёт новое из файлов
 * сессий Claude Code и pi; смысла строк не знает, чистит и разбирает polis.
 * `work`, `projects`, `deeds`, `goal`, `task` и `trap` — команды агента. Пакетов
 * не берёт: только Bun и `node:*`. `process` — только здесь (ARC-09).
 * @see docs/guides/client.md
 */
import { realpath, rename, stat } from 'node:fs/promises';
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from 'node:path';
import { parseArgs } from 'node:util';

/** Строк в одной части, байт. */
const LIMIT = 8 * 1024 * 1024;
/** Столько после новых строк напоминаем о себе; polis закрывает ход за 15. */
const IDLE_MS = 20 * 60_000;
const TIMEOUT_MS = 60_000;
/** Агент ждать не должен: запись дойдёт и без ответа. */
const ASK_MS = 5000;
/** Чтение, без которого команде нечего делать: одна потеря в сети — не отказ. */
const READ_TRIES = 2;
/** Правка дела: столько ждём ответа и столько же — перед повтором. */
const DEED_MS = 10_000;
const DEED_TRIES = 3;
/** Подсказку не просили: каждую упавшую команду она держит не дольше. */
const HINT_MS = 1500;
/** Git на своей машине отвечает за миллисекунды. */
const GIT_MS = 2000;
/** Отказ этой части: другие файлы он не держит. */
const SKIPPED = new Set([400, 413, 422, 500]);
const EXIT_CONFIG = 3;
const CONFIG_FILE = '.config/polis-client/config.json';

const HELP = `polis — запись о работе для заказчика

  polis work "Войти можно и после перезапуска сервера. Готово, не выпущено."
      Дело закончено: одна-две фразы — что теперь можно и выпущено ли.
      Проект берётся по каталогу, часы подставит polis. Отличается:
      --project компания/проект   работа не того проекта, чей это каталог
      --blocker "Ждём доступ"     что мешает
  polis projects
      Открытые проекты.
  polis deeds --help
      Дела проекта: посмотреть, завести цель или задачу, сдать, закрыть.
  polis trap --help
      Ошибки, на которые уже налетали: найти решение, записать своё.

Когда звать: дело закончено; берёшься за другое; перед сбросом беседы или
долгим ожиданием человека. Мелочь и ответ на вопрос записи не требуют.
Запись — сам вывод команды: зови её отдельно и вывод не обрезай (| tail).
Ошибся — повтори сразу: в споре верна последняя. Не тот проект — повтори тот же
текст с верным --project.`;

const DEEDS_HELP = `polis deeds, goal, task — дела проекта: цели и задачи

  polis deeds [3f2a91c0]
      Открытые дела проекта; с id — одно целиком, и закрытое в нём.
  polis goal add 'Имя' --result 'что будет готово'
      Завести цель; ещё --check 'как проверить', --due 2027-01-15
      --in 3f2a91c0               внутри этой цели; нет — в самом проекте
  polis goal start 3f2a91c0
  polis goal change 3f2a91c0 --name, --result, --check, --due
      --why 'почему сдвинули срок'
  polis goal submit 3f2a91c0 --ready 'что готово' --where 'где посмотреть'
  polis goal cancel 3f2a91c0 --why 'почему не нужна'
  polis goal accept 3f2a91c0 --words 'что сказал человек'
  polis goal return 3f2a91c0 --why 'что не годится'
  polis task add 'Что сделать'    ещё --in 3f2a91c0, --due 2027-01-15
  polis task change 81bc02d4 --text, --due
  polis task done 81bc02d4 --words 'что сделано'
  polis task cancel 81bc02d4 --why 'почему не нужна'

Проект — по каталогу, другой — --project компания/проект. Id — первые знаки из
polis deeds.
Цель — результат, его принимают: завести, начать, сдать; перед сдачей всё внутри
закрыто. Задача — твой шаг к ней: закрываешь сам, без приёмки.
Приёмку и возврат записывай по слову человека о показанном результате, в --words и
--why — его слова. Так же с задачей, которую делает он сам: отметь по его слову.
Только человек: изменить и закрыть сам проект, вести прочие задачи людей. Пиши
словами для человека, видят все: ключей и личного не пиши.
Нет ответа — команда повторит сама. Сказала «исход неизвестен» — сделай, что она
напечатала: повтор add второго дела не заведёт.`;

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

/**
 * `projects`: полный путь каталога → «компания/проект». `shared` — каталоги,
 * общие для проектов: работа в них — того проекта, из которого запущена сессия.
 */
export type Config = {
  url: string;
  key: string;
  projects: Record<string, string>;
  shared?: readonly string[];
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
  /** Каталоги настройки и копии веток, что есть сейчас. */
  private projects: Config['projects'] = {};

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
    const { config, home, log } = this.spec;
    const projects = await withCopies(config.projects, home);
    if (!projects) {
      // Отдать без копий — их работа стала бы чужой, а отметка ушла бы вперёд.
      log('git не ответил — проход прерван');
      return false;
    }
    this.projects = projects;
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
    const named = await this.projectsFor(path);
    const projects = Object.entries(named).map(([dir, project]) => ({
      dir,
      project,
    }));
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

  /** Каталоги для файла сессии: общие — у проекта, из которого она запущена. */
  private async projectsFor(path: string): Promise<Config['projects']> {
    const { shared = [] } = this.spec.config;
    if (shared.length === 0) return this.projects;
    const launch = launchIn((await linesFrom(path, 0)) ?? '');
    const project = launch && projectAt(this.projects, launch);
    if (!project) return this.projects;
    const own = shared.map((dir) => [dir, project]);
    return { ...Object.fromEntries(own), ...this.projects };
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
    const { projects, shared = [] } = this.spec.config;
    for (const dir of new Set([...Object.keys(projects), ...shared])) {
      if (!(await isDirectory(dir))) {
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

type Project = {
  readonly projectId: string;
  readonly address: string;
  /** По уровням адреса — нынешнее имя и прежние; нет — имён не меняли. */
  readonly names?: readonly (readonly string[])[];
};

/** Открытые проекты или почему их списка нет. */
type Asked = { open: Project[]; why?: never } | { open?: never; why: string };

/** Чей каталог, не узнать: сказать «ничей» было бы неправдой. */
class GitSilent extends Error {}

/** Команда агента: настройка, проекты и отказ. */
class Desk {
  constructor(protected readonly spec: Machine & { readonly config: Config }) {}

  protected async openProjects(tries = READ_TRIES): Promise<Asked> {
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
      if (tries > 1) return this.openProjects(tries - 1);
      return { why: 'polis не ответил' };
    }
  }

  /** Проект этого каталога: по настройке, а нет — по копии ветки. */
  protected async here(): Promise<string | undefined> {
    const { config, cwd, home } = this.spec;
    const recorded = projectAt(config.projects, cwd);
    if (recorded !== undefined) return recorded;
    const projects = await withCopies(config.projects, home);
    if (!projects) throw new GitSilent();
    return projectAt(projects, cwd);
  }

  protected notHere(has: string): string {
    const { cwd } = this.spec;
    return `каталог ${cwd} не записан за проектом: назови --project; ${has}`;
  }

  protected refuse(reason: string): number {
    this.spec.fail(reason);
    return 1;
  }
}

/**
 * Запись о работе и список проектов. Своей доставки у записи нет: метка в
 * выводе ложится в файл сессии, а его уносит проход.
 */
class AgentDesk extends Desk {
  async work(said: {
    text: string;
    project?: string;
    blocker?: string;
  }): Promise<number> {
    const { now, log } = this.spec;
    const { open, why } = await this.openProjects(1);
    const known = open?.map(({ address }) => address) ?? this.configured();
    const has = `есть: ${known.join(', ') || 'ни одного'}`;
    const wanted = said.project?.trim() ?? (await this.here());
    if (wanted === undefined) return this.refuse(this.notHere(has));
    // Без ответа polis имя проверит приём: слова терять незачем.
    const project = open
      ? projectNamed(open, wanted)?.address
      : (known.find((name) => isSame(name, wanted)) ?? wanted);
    if (!project) return this.refuse(`нет проекта «${wanted}»; ${has}`);
    const mark = {
      v: 1,
      at: now(),
      project,
      explicit: said.project === undefined ? undefined : true,
      text: said.text.trim(),
      blocker: said.blocker?.trim() || undefined,
    };
    log(`polis-work ${JSON.stringify(mark)}`);
    log(`записано: ${project}${open ? '' : ` — ${why}, проверю позже`}`);
    return 0;
  }

  async projects(): Promise<number> {
    const { open, why } = await this.openProjects();
    if (!open) {
      const names = this.configured().join(', ') || 'ни одного';
      return this.refuse(`${why}; в настройке: ${names}`);
    }
    const here = await this.here();
    const own = here === undefined ? undefined : projectNamed(open, here);
    for (const project of open) {
      const mark = project === own ? ' (этот каталог)' : '';
      this.spec.log(`${project.address}${mark}`);
    }
    this.advise(open, here);
    return 0;
  }

  /** Чья работа до polis не дойдёт и где это поправить. */
  private advise(open: readonly Project[], here: string | undefined): void {
    const { config, home, log } = this.spec;
    const file = join(home, CONFIG_FILE);
    if (here === undefined) {
      log(
        `этот каталог ничей, его работа в polis не попадёт: запиши его за проектом в ${file}`,
      );
    }
    for (const name of this.configured()) {
      if (projectNamed(open, name)) continue;
      const dirs = Object.entries(config.projects)
        .filter(([, project]) => project === name)
        .map(([dir]) => dir);
      log(
        `нет открытого проекта «${name}», за ним записаны ${dirs.join(', ')}: поправь имя в ${file}`,
      );
    }
  }

  private configured(): string[] {
    return [...new Set(Object.values(this.spec.config.projects))];
  }
}

type Issue = { readonly path?: string; readonly message: string };
/** Отказ polis: код и что к нему приложено. */
type Refusal<P = object> = {
  readonly code: string;
  readonly payload?: P & { readonly issues?: readonly Issue[] };
};
/** Не JSON — отказ входа или страница nginx: только статус. */
type Said<T, P> = {
  readonly status: number;
  readonly value?: T;
  readonly error?: Refusal<P>;
};

/** Запрос под ключом, тело сжато; нет ответа — `undefined`. */
async function post<T, P = object>(
  { url, key }: Config,
  path: string,
  input: object,
  ms: number,
): Promise<Said<T, P> | undefined> {
  let status: number;
  let said: string;
  try {
    const response = await fetch(`${url}${path}`, {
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
    return undefined;
  }
  try {
    const { value, error } = JSON.parse(said);
    return { status, value, error };
  } catch {
    return { status };
  }
}

/** Что не так в полях; не о полях — пусто. */
const issuesOf = (payload?: { readonly issues?: readonly Issue[] }): string =>
  (payload?.issues ?? [])
    .map(({ path, message }) => (path ? `${path} — ${message}` : message))
    .join('; ');

type Person = { readonly name?: string };
type Words = { readonly text: string };
/** Цель; без `step` — верхняя в проекте со своим полисом. */
type Goal = {
  readonly projectId: string;
  readonly goalId?: string;
  readonly name: string;
  readonly result?: string;
  readonly check?: string;
  readonly due?: string;
  readonly manager: Person;
  readonly state: string;
  readonly step?: string;
  readonly submission?: { readonly ready: Words; readonly where: Words };
  readonly returned?: { readonly words: Words };
  readonly closed?: { readonly cancelled?: boolean };
  readonly within?: readonly { readonly projectId: string }[];
  readonly acceptors?: readonly Person[];
};
type Task = {
  readonly taskId: string;
  readonly goal?: { readonly projectId: string };
  readonly text: string;
  readonly due?: string;
  readonly state: string;
  readonly agent?: true;
  readonly app?: { readonly name: string };
  readonly assignee?: { readonly person: Person };
  /** Кому предложили; отказались — `declinedAt`. */
  readonly people?: readonly {
    readonly person: Person;
    readonly declinedAt?: number;
  }[];
  readonly closed?: { readonly words?: Words; readonly reason?: Words };
};
type GoalDeed = { readonly id: string; readonly goal: Goal };
type TaskDeed = { readonly id: string; readonly task: Task };
type Deed = GoalDeed | TaskDeed;
type OpenProject = Goal & {
  readonly polis: { readonly polisId: string };
  readonly ownPolisId?: string;
  readonly nested?: Goal;
};
/** Проект и всё, что в нём, на любой глубине. */
type Deeds = {
  readonly address: string;
  /** Полис, где лежат его дела. */
  readonly polisId: string;
  /** Внешняя всем; у проекта со своим полисом дела лежат прямо в полисе. */
  readonly rootId?: string;
  readonly projectId: string;
  readonly all: readonly Deed[];
  /** Каталог записан за вложенной целью — она сама. */
  readonly self?: GoalDeed;
};
type DeedPayload = {
  readonly step?: string;
  readonly state?: string;
  readonly cancelled?: boolean;
  readonly denyMessage?: string;
  readonly name?: string;
  readonly projects?: readonly {
    readonly projectId: string;
    readonly name: string;
  }[];
  readonly tasks?: readonly {
    readonly taskId: string;
    readonly text: string;
    readonly personIds?: readonly string[];
    readonly app?: { readonly name: string };
  }[];
};
type DeedRefusal = Refusal<DeedPayload>;

const short = (id: string) => id.slice(0, 8);
const nameOf = ({ name }: Person) => name ?? 'имя неизвестно';
/** Кто примет: пусто — решающий ушёл. */
const acceptorsOf = ({ acceptors = [] }: Goal) =>
  acceptors.map(nameOf).join(' или ') || 'тот, кого назовёт человек';
/** В строке списка — начало; целиком — по id. */
const brief = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > 80 ? `${line.slice(0, 80)}…` : line;
};

const goalEnd = (state: string, cancelled?: boolean) => {
  if (state === 'completed') return 'выполнена';
  return cancelled ? 'отменена' : 'остановлена';
};
function goalState(goal: Goal): string {
  const { state, step, returned, closed } = goal;
  if (state !== 'open') return goalEnd(state, closed?.cancelled);
  if (step === 'next') return 'не начата';
  if (step === 'submitted') return `сдана, примет ${acceptorsOf(goal)}`;
  if (step !== 'started') return 'открыта';
  return returned ? `вернули: ${brief(returned.words.text)}` : 'в работе';
}

const TASK_ENDS: Readonly<Record<string, string>> = {
  done: 'выполнена',
  cancelled: 'отменена',
  declined: 'отказались',
  expired: 'истекла',
  became: 'стала целью',
};
function taskState(task: Task): string {
  const { state, closed, agent, app, assignee, people = [] } = task;
  if (closed) return TASK_ENDS[state] ?? state;
  if (agent) return 'ведёт агент';
  if (app) return `закроет приложение ${app.name}`;
  if (assignee) return `делает ${nameOf(assignee.person)}`;
  const free = people.filter(({ declinedAt }) => declinedAt === undefined);
  const names = free.map(({ person }) => nameOf(person)).join(', ');
  return names ? `ждёт, кто возьмёт: ${names}` : 'делать некому';
}

function rowOf(deed: Deed): string {
  const till = ({ due }: { due?: string }) => (due ? ` · до ${due}` : '');
  const no = short(deed.id);
  if ('goal' in deed) {
    const { goal } = deed;
    return `${no}  цель    ${goalState(goal)}  ${goal.name}${till(goal)}`;
  }
  const { task } = deed;
  return `${no}  задача  ${taskState(task)}  ${task.text}${till(task)}`;
}

const isOpen = (deed: Deed) =>
  'goal' in deed ? deed.goal.state === 'open' : !deed.task.closed;
const outerOf = (deed: Deed) =>
  'goal' in deed ? deed.goal.goalId : deed.task.goal?.projectId;

/** Дело по первым знакам id или почему его не назвать. */
function find({ all, self, address }: Deeds, start: string): Deed | string {
  const own = self ? [self, ...all] : all;
  const found = own.filter(({ id }) => id.startsWith(start.toLowerCase()));
  const [deed, ...others] = found;
  if (!deed) return `в проекте «${address}» нет дела ${start}: polis deeds`;
  if (others.length === 0) return deed;
  const ids = found.map(({ id }) => id).join(', ');
  return `${start} подходит нескольким, назови длиннее: ${ids}`;
}

/** Что делает действие с названным делом. */
type Act = {
  readonly did: string;
  readonly input: (said: DeedWords) => object;
  /** Отказ на свой повтор, который значит «уже сделано». */
  readonly isDone: (refusal: DeedRefusal) => boolean;
  /** Так было и до команды: тогда «уже сделано» — не о ней. */
  readonly was: (deed: Deed, said: DeedWords) => boolean;
};
const wasAt = (step: string) => (deed: Deed) =>
  'goal' in deed && deed.goal.state === 'open' && deed.goal.step === step;
const wasEnded = (state: string) => (deed: Deed) =>
  'goal' in deed ? deed.goal.state === state : deed.task.state === state;
/** Всё названное совпадает с тем, что есть. */
const wasSame = (deed: Deed, { name, result, check, due, text }: DeedWords) => {
  const now = 'goal' in deed ? deed.goal : deed.task;
  const has = Object.entries(now);
  return Object.entries({ name, result, check, due, text }).every(
    ([key, value]) =>
      value === undefined ||
      has.some(([field, is]) => field === key && is === value.trim()),
  );
};
const isAt =
  (step: string) =>
  ({ code, payload }: DeedRefusal) =>
    code === 'PROJECT_GOAL_WRONG_STATE' && payload?.step === step;
const isSameAs = ({ code }: DeedRefusal) => code.endsWith('_NOTHING_CHANGED');
const isEnded =
  (state: string) =>
  ({ code, payload }: DeedRefusal) =>
    code === 'TASK_CLOSED' && payload?.state === state;
const ACTS: Readonly<Record<string, Act>> = {
  'goal start': {
    did: 'начата',
    input: () => ({}),
    ...{ isDone: isAt('started'), was: wasAt('started') },
  },
  'goal change': {
    did: 'изменена',
    input: ({ name, result, check, due, why }) => ({
      ...{ name, result, check, due, reason: why },
    }),
    ...{ isDone: isSameAs, was: wasSame },
  },
  'goal submit': {
    did: 'сдана',
    input: ({ ready, where }) => ({ ready, where }),
    ...{ isDone: isAt('submitted'), was: wasAt('submitted') },
  },
  'goal cancel': {
    did: 'отменена',
    input: ({ why }) => ({ reason: why }),
    isDone: ({ code, payload }) =>
      code === 'PROJECT_CLOSED' && payload?.cancelled === true,
    was: (deed) => 'goal' in deed && deed.goal.closed?.cancelled === true,
  },
  // Система слов не проверяет: чьи они, говорит `--help`.
  'goal accept': {
    did: 'принята',
    input: ({ words }) => ({ words, basis: 'own' }),
    isDone: ({ code, payload }) =>
      code === 'PROJECT_CLOSED' && payload?.state === 'completed',
    was: wasEnded('completed'),
  },
  'goal return': {
    did: 'возвращена',
    input: ({ why }) => ({ words: why, basis: 'own' }),
    ...{ isDone: isAt('started'), was: wasAt('started') },
  },
  'task change': {
    did: 'изменена',
    input: ({ text, due }) => ({ text, due }),
    ...{ isDone: isSameAs, was: wasSame },
  },
  'task done': {
    did: 'выполнена',
    input: ({ words }) => ({ words }),
    ...{ isDone: isEnded('done'), was: wasEnded('done') },
  },
  'task cancel': {
    did: 'отменена',
    input: ({ why }) => ({ reason: why }),
    ...{ isDone: isEnded('cancelled'), was: wasEnded('cancelled') },
  },
};

/** Аргумент, каким его примет оболочка. */
const quoted = (arg: string) =>
  /^[\w./:=@-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", `'\\''`)}'`;

/** Дела проекта: `polis deeds`, `goal` и `task`. */
class DeedDesk extends Desk {
  async run(command: DeedCommand): Promise<number> {
    const { word, act, first, said } = command;
    const deeds = await this.deeds(said.project);
    if (typeof deeds === 'string') return this.refuse(deeds);
    if (word === 'deeds') return this.show(deeds, first);
    if (act === 'add') return this.add(command, deeds);
    const deed = find(deeds, first);
    if (typeof deed === 'string') return this.refuse(deed);
    const isGoal = 'goal' in deed;
    if (isGoal !== (word === 'goal')) return this.refuse(this.other(deed));
    if (act === 'done' && !said.words && !isGoal && !deed.task.agent) {
      return this.refuse('задача человека: нужен --words — его слова');
    }
    const doing = ACTS[`${word} ${act}`];
    if (!doing) return this.refuse('не разобрал команду');
    const { did, input, was } = doing;
    const isDone = was(deed, said) ? () => false : doing.isDone;
    const whose = isGoal ? { projectId: deed.id } : { taskId: deed.id };
    const who =
      act === 'submit' && isGoal ? `, примет ${acceptorsOf(deed.goal)}` : '';
    return this.send(command, deeds.address, {
      input: { ...whose, ...input(said) },
      ...{ did, isDone, done: `${did}: ${short(deed.id)}${who}` },
      look: short(deed.id),
    });
  }

  private async add(command: DeedCommand, deeds: Deeds): Promise<number> {
    const { word, first, said } = command;
    const { result, check, due } = said;
    // Id придуман до отправки: повтор узнает по нему своё.
    const id = said.id ?? crypto.randomUUID();
    const inside = said.in === undefined ? undefined : find(deeds, said.in);
    if (typeof inside === 'string') return this.refuse(inside);
    if (inside && !('goal' in inside)) return this.refuse(this.other(inside));
    const { polisId, rootId, projectId } = deeds;
    const input =
      word === 'goal'
        ? {
            ...{ goalId: inside?.id ?? projectId, projectId: id },
            ...{ name: first, result, check, due },
          }
        : {
            ...{ polisId, goalId: inside?.id ?? rootId, taskId: id },
            ...{ text: first, due },
          };
    const did = 'заведена';
    const isDone = ({ code }: DeedRefusal) => code.endsWith('_ID_TAKEN');
    const args = said.id ? command.args : [...command.args, '--id', id];
    const done = `${did}: ${short(id)}`;
    const todo = { input, did, isDone, done };
    return this.send({ ...command, args }, deeds.address, todo);
  }

  /** Исход неизвестен — повторяет то же: сделанное ответит «уже так». */
  private async send(
    { word, act, said, args }: DeedCommand,
    address: string,
    todo: {
      readonly input: object;
      readonly done: string;
      /** Дело, что уже есть: сделано ли, видно по нему. */
      readonly look?: string;
    } & Pick<Act, 'did' | 'isDone'>,
  ): Promise<number> {
    const { input, did, done, isDone, look } = todo;
    const path = `/deeds/${word}/${act}`;
    for (let sent = 0; sent < DEED_TRIES; sent++) {
      // Прежняя попытка ещё могла стоять у сервиса в очереди.
      if (sent > 0) await Bun.sleep(DEED_MS);
      const { config } = this.spec;
      const reply = await post<object, DeedPayload>(
        ...([config, path, input, DEED_MS] as const),
      );
      if (!reply || reply.status >= 500) continue;
      const { status, value, error } = reply;
      // С готовым id и первый раз — повтор: строку дала сама команда.
      const isRepeat = sent > 0 || said.id !== undefined;
      if (value || (isRepeat && error && isDone(error))) {
        this.spec.log(done);
        return 0;
      }
      return this.refuse(`не ${did}: ${deedWhy(status, error)}`);
    }
    // Повторить могут из другого каталога: проект — словом.
    const place = ['--project', address];
    const line = (words: readonly string[]) =>
      ['polis', ...words].map(quoted).join(' ');
    const again = line(said.project ? args : [...args, ...place]);
    return this.refuse(
      look
        ? `исход неизвестен, сначала посмотри: ${line(['deeds', look, ...place])}\nне сделано — повтори так: ${again}`
        : `исход неизвестен, повтори так: ${again}`,
    );
  }

  private other(deed: Deed): string {
    return 'goal' in deed
      ? `${short(deed.id)} — цель, а не задача: ${deed.goal.name}`
      : `${short(deed.id)} — задача, а не цель: ${deed.task.text}`;
  }

  private show(deeds: Deeds, start: string): number {
    const { log } = this.spec;
    if (!start) {
      const { address, all, rootId, self } = deeds;
      const rows = self ? [rowOf(self)] : [];
      const lines = [...rows, ...this.tree(all.filter(isOpen), rootId)];
      const closed = all.filter((deed) => !isOpen(deed));
      const goals = closed.filter((deed) => 'goal' in deed).length;
      log(
        [
          ...[address, ...(lines.length > 0 ? lines : ['открытых дел нет'])],
          `закрыто: целей ${goals}, задач ${closed.length - goals}`,
        ].join('\n'),
      );
      return 0;
    }
    const deed = find(deeds, start);
    if (typeof deed === 'string') return this.refuse(deed);
    const inside = 'goal' in deed ? this.tree(deeds.all, deed.id, '  ') : [];
    log([deed.id, rowOf(deed), ...factsOf(deed), ...inside].join('\n'));
    return 0;
  }

  /** Строки дел внутри `outer`, глубже — с отступом. */
  private tree(all: readonly Deed[], outer?: string, pad = ''): string[] {
    return all
      .filter((deed) => outerOf(deed) === outer)
      .flatMap((deed) => [
        `${pad}${rowOf(deed)}`,
        ...('goal' in deed ? this.tree(all, deed.id, `${pad}  `) : []),
      ]);
  }

  private async deeds(named?: string): Promise<Deeds | string> {
    const { open, why } = await this.openProjects();
    if (!open) return why;
    const has = `есть: ${open.map((one) => one.address).join(', ') || 'ни одного'}`;
    const wanted = named?.trim() ?? (await this.here());
    if (wanted === undefined) return this.notHere(has);
    const project = projectNamed(open, wanted);
    if (!project) return `нет проекта «${wanted}»; ${has}`;
    const { address, projectId } = project;
    const read = await this.read<OpenProject>('project', { projectId });
    if (typeof read === 'string') return read;
    const { ownPolisId, polis, nested } = read;
    const polisId = ownPolisId ?? polis.polisId;
    const lists = await Promise.all([
      this.read<Goal[]>('goals', { polisId }),
      this.read<Task[]>('tasks', { polisId }),
      ownPolisId ? this.read<Goal[]>('projects', { polisId }) : [],
    ]);
    const [goals, tasks, tops] = lists;
    if (typeof goals === 'string') return goals;
    if (typeof tasks === 'string') return tasks;
    if (typeof tops === 'string') return tops;
    const inside = goals.filter(
      ({ within = [] }) =>
        ownPolisId || within.some((outer) => outer.projectId === projectId),
    );
    const own = [...tops, ...inside];
    const ids = new Set([projectId, ...own.map((goal) => goal.projectId)]);
    const all: Deed[] = [
      ...tasks
        .filter(({ goal }) => (goal ? ids.has(goal.projectId) : ownPolisId))
        .map((task) => ({ id: task.taskId, task })),
      ...own.map((goal) => ({ id: goal.projectId, goal })),
    ];
    const self = nested && { id: projectId, goal: nested };
    const rootId = ownPolisId ? undefined : projectId;
    return { ...{ address, projectId, polisId, rootId }, all, self };
  }

  private async read<T>(
    what: string,
    input: object,
    tries = READ_TRIES,
  ): Promise<T | string> {
    const { config } = this.spec;
    const reply = await post<T>(config, `/deeds/${what}`, input, ASK_MS);
    if (!reply && tries > 1) return this.read(what, input, tries - 1);
    if (!reply) return 'нет связи с polis, ничего не сделано';
    const { status, value, error } = reply;
    return value ?? deedWhy(status, error);
  }
}

/** Дело целиком: что под строкой. */
function factsOf(deed: Deed): string[] {
  const fact = (label: string, text?: string) =>
    text ? [`  ${label}: ${text.replaceAll('\n', '\n    ')}`] : [];
  if ('task' in deed) {
    const { closed } = deed.task;
    return [
      ...fact('сделано', closed?.words?.text),
      ...fact('почему', closed?.reason?.text),
    ];
  }
  const { result, check, manager, submission, returned } = deed.goal;
  return [
    ...fact('результат', result),
    ...fact('как проверить', check),
    ...fact('ведёт', nameOf(manager)),
    ...fact('готово', submission?.ready.text),
    ...fact('где посмотреть', submission?.where.text),
    ...fact('вернули', returned?.words.text),
  ];
}

const STEPS: Readonly<Record<string, string>> = {
  next: 'цель ещё не начата: polis goal start',
  started: 'цель уже в работе',
  submitted: 'цель сдана и ждёт приёмки',
};
const DEED_WHY: Readonly<Record<string, string>> = {
  PROJECT_BY_PERSON_ONLY: 'это делает человек в своём приложении',
  PROJECT_INSIDE_GOAL: 'это делает человек в своём приложении',
  PROJECT_NOT_NESTED: 'это верхняя цель, её ведёт человек',
  PROJECT_HAS_OWN_POLIS:
    'у проекта свой полис, цель прямо в нём заводит человек; внутри его цели — назови --in',
  PROJECT_NAME_TAKEN: 'имя занято: такая цель здесь есть или была',
  PROJECT_REASON_REQUIRED: 'срок сдвигают с причиной: добавь --why',
  PROJECT_NOTHING_CHANGED: 'менять нечего, всё уже так',
  PROJECT_MANAGER_NOT_MEMBER:
    'руководитель внешней цели ушёл: пусть человек назовёт нового',
  TASK_NOTHING_CHANGED: 'менять нечего, всё уже так',
  POLIS_CLOSED: 'полис закрыт',
};

/** Отказ словами: что делать дальше; незнакомый — кодом. */
function deedWhy(status: number, error?: DeedRefusal): string {
  if (!error) {
    if (status === 403) {
      return 'этому ключу дела вести не дали: право даёт тот, кто держит сервис';
    }
    return `polis ответил ${status}`;
  }
  const { code, payload } = error;
  if (code === 'PROJECT_INSIDE_OPEN') return insideOpen(payload);
  if (code === 'ACCESS_DENIED') return `нет права: ${payload?.denyMessage}`;
  if (code === 'PROJECT_CLOSED') {
    const { state = '', cancelled } = payload ?? {};
    return `цель уже закрыта: ${goalEnd(state, cancelled)}`;
  }
  if (code === 'TASK_CLOSED') {
    return `задача уже закрыта: ${TASK_ENDS[payload?.state ?? '']}`;
  }
  const step = STEPS[payload?.step ?? ''];
  if (code === 'PROJECT_GOAL_WRONG_STATE' && step) return step;
  return (
    DEED_WHY[code] ?? (issuesOf(payload) || `polis ответил ${status} ${code}`)
  );
}

/** Что внутри открыто и кто это закроет. */
function insideOpen({ tasks = [], projects = [] }: DeedPayload = {}): string {
  const rows = [
    ...tasks.map(({ taskId, text, personIds, app }) => {
      const no = short(taskId);
      const isMine = !app && personIds?.length === 0;
      const how = isMine ? `закрой: polis task done ${no}` : 'закроют люди';
      return `${no}  задача  ${text} — ${how}`;
    }),
    ...projects.map(({ projectId, name }) => {
      const no = short(projectId);
      return `${no}  цель    ${name} — ещё не принята: polis deeds ${no}`;
    }),
  ];
  return ['внутри открыто:', ...rows].join('\n');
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
type TrapError = Refusal<{ readonly similar?: readonly Found[] }>;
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
class TrapDesk extends Desk {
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
    const { config } = this.spec;
    const reply = await post<T>(config, `/traps/${action}`, input, ms);
    if (!reply) return { why: 'нет связи с polis' };
    const { status, value, error } = reply;
    if (value !== undefined) return { value };
    if (error) return { why: whyOf(status, error), error };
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
  const issues = issuesOf(payload);
  if (issues) return `${issues} (${LIMITS})`;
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

/** Проект ближайшего внешнего каталога. */
function projectAt(
  projects: Config['projects'],
  path: string,
): string | undefined {
  const [nearest] = Object.entries(projects)
    .filter(([dir]) => path === dir || path.startsWith(`${dir}/`))
    .sort(([a], [b]) => b.length - a.length);
  return nearest?.[1];
}

const isDirectory = async (path: string) =>
  (await stat(path).catch(() => undefined))?.isDirectory() ?? false;

/** Лежит ли путь в каталоге; сам каталог — тоже. */
const isIn = (dir: string, path: string) =>
  !relative(dir, path).startsWith('..');

/**
 * Рабочие копии репозитория, чей корень — этот каталог, главная первой. Каталог
 * внутри репозитория не в счёт: иначе весь дом под git стал бы одним проектом.
 * Git не ответил в срок — `undefined`.
 */
async function copiesOf(dir: string): Promise<readonly string[] | undefined> {
  try {
    const git = Bun.spawn(
      ['git', '-C', dir, 'worktree', 'list', '--porcelain'],
      { stdin: 'ignore', stderr: 'ignore', timeout: GIT_MS },
    );
    const said = await new Response(git.stdout).text();
    const code = await git.exited;
    if (git.signalCode) return undefined;
    if (code !== 0) return [];
    const key = 'worktree ';
    const dirs = said
      .split('\n')
      .filter((line) => line.startsWith(key))
      .map((line) => line.slice(key.length));
    return dirs.includes(dir) ? dirs : [];
  } catch {
    // Git не стоит: копий не узнать, настройка работает и без них.
    return [];
  }
}

/**
 * Каталоги настройки и копии веток тех же репозиториев. Записанное сильнее:
 * копия в записанном каталоге остаётся за ним. Записаны разные проекты — новая
 * копия у того, чья главная; не записана и она — ничья. Ничья и тогда, когда за
 * другим проектом записана часть репозитория: чья работа в копии, не сказать.
 * Домашний каталог и те, в которых он лежит, не добавляются: своим стало бы всё.
 * Git не ответил — `undefined`.
 */
async function withCopies(
  projects: Config['projects'],
  home: string,
): Promise<Config['projects'] | undefined> {
  const recorded = Object.entries(projects);
  const repos: (readonly string[])[] = [];
  for (const dirs of await Promise.all(
    recorded.map(([dir]) => copiesOf(dir)),
  )) {
    if (!dirs) return undefined;
    repos.push(dirs);
  }
  // Git называет настоящие пути.
  const own = await realpath(home);
  // Записанное, что не корень рабочей копии, — часть чьего-то репозитория.
  // Удалённая копия корнем тоже не названа, но частью не была.
  const isThere = await Promise.all(recorded.map(([dir]) => isDirectory(dir)));
  const parts = recorded.filter((_, i) => isThere[i] && !repos[i]?.length);
  const copies = repos.flatMap((dirs) => {
    const [main = ''] = dirs;
    const names = new Set(dirs.flatMap((dir) => projects[dir] ?? []));
    const [only] = names;
    const project = projects[main] ?? (names.size === 1 ? only : undefined);
    const isShared = parts.some(
      ([part, name]) => name !== project && dirs.some((dir) => isIn(dir, part)),
    );
    if (project === undefined || isShared) return [];
    return dirs
      .filter((dir) => !isIn(dir, own) && !projectAt(projects, dir))
      .map((dir) => [dir, project] as const);
  });
  return { ...projects, ...Object.fromEntries(copies) };
}

/** Знаки, которые рисуются пустым местом, и те, что не рисуются вовсе. */
const BLANK = /[\u115f\u1160\u2800\u3164\uffa0]/gu;
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/gu;

/** Регистр, лишние пробелы и невидимые знаки имён не различают. */
const keyOf = (name: string) =>
  name
    .replace(BLANK, ' ')
    .replace(INVISIBLE, '')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
const isSame = (a: string, b: string) => keyOf(a) === keyOf(b);

/** Складывается ли адрес из этих имён, по одному с уровня; «/» бывает и в имени. */
function isMadeOf(
  path: string,
  [names, ...inner]: readonly (readonly string[])[],
): boolean {
  if (!names) return path === '';
  return names.some((name) => {
    const start = `/${keyOf(name)}`;
    return path.startsWith(start) && isMadeOf(path.slice(start.length), inner);
  });
}

/**
 * Проект с этим именем, как его узнаёт и приём: нынешнее сильнее прежнего;
 * подошли по прежним двое — никакой.
 */
function projectNamed(
  open: readonly Project[],
  name: string,
): Project | undefined {
  const now = open.find(({ address }) => isSame(address, name));
  if (now) return now;
  const path = `/${keyOf(name)}`;
  const [former, ...others] = open.filter(
    ({ names }) => names && isMadeOf(path, names),
  );
  return others.length > 0 ? undefined : former;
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

/** Каталог запуска — первый названный в файле сессии. */
function launchIn(lines: string): string | undefined {
  for (const line of lines.split('\n')) {
    if (!line.includes('"cwd"')) continue;
    try {
      const cwd = JSON.parse(line)?.cwd;
      if (typeof cwd === 'string') return cwd;
    } catch {
      // Битая строка: каталог назовёт следующая.
    }
  }
  return undefined;
}

/** Настройка или причина, по которой она не годится; ключа в причине нет. */
async function readConfig(path: string): Promise<Config | string> {
  const file = Bun.file(path);
  if (!(await file.exists())) return `нет файла ${path}`;
  // Текст ошибки разбора не берём: в нём куски файла.
  const said = await file.json().catch(() => null);
  if (!said) return `не JSON: ${path}`;
  const { url, key, projects, shared = [] } = said;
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
  const isFull = (dir: unknown) => typeof dir === 'string' && isAbsolute(dir);
  if (!Array.isArray(shared) || !shared.every(isFull)) {
    return 'shared — нужны полные пути каталогов';
  }
  // Без косой черты на конце: каталоги сравниваются как строки.
  const dirs = pairs.map(([dir, project]) => [resolve(dir), project]);
  return {
    url,
    key,
    projects: Object.fromEntries(dirs),
    shared: shared.map((dir) => resolve(dir)),
  };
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

/** Слова команды: ключ → значение. */
type DeedWords = Partial<Record<DeedKey, string>>;
type DeedCommand = {
  readonly word: 'deeds' | 'goal' | 'task';
  readonly act: string;
  /** Имя, текст или id; у `deeds` бывает пусто. */
  readonly first: string;
  readonly said: DeedWords;
  /** Как набрали: строка для повтора. */
  readonly args: readonly string[];
};

type Command =
  | { word: 'help'; text: string }
  | { word: 'deed'; deed: DeedCommand }
  | { word: 'pass' | 'projects' }
  | { word: 'trap'; trap: TrapCommand }
  | { word: 'work'; said: Parameters<AgentDesk['work']>[0] };

/** Ключ команды, со значением через «=» или без. */
const KEY_ARG = /^(?:--(?:project|blocker|help)(?:=|$)|-h$)/;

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
 * Ключи со значениями и слова между ними, или причина отказа. Разбор свой:
 * `parseArgs` не берёт значение с «-» впереди, а с него начинается и `-bash: …`.
 */
function readKeys<K extends string>(
  args: readonly string[],
  keys: readonly K[],
  known: readonly string[],
): { said: Partial<Record<K, string[]>>; words: string[] } | string {
  const said: Partial<Record<K, string[]>> = {};
  const words: string[] = [];
  const queue = [...args];
  for (let arg = queue.shift(); arg !== undefined; arg = queue.shift()) {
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
    const isKey = known.some((one) => value === `--${one}`);
    if (!value?.trim() || isKey) return `у --${key} нет значения`;
    said[key] = [...(said[key] ?? []), value];
  }
  const [, extra] = words;
  if (extra !== undefined) return `не разобрал «${extra}»: слова — в кавычках`;
  return { said, words };
}

/** Слова `polis trap` или причина отказа. */
function readTrap([word, ...args]: readonly string[]): TrapCommand | string {
  // Весь остаток — текст ошибки: ключей у поиска нет.
  if (word === 'find') {
    const text = args.join(' ').trim();
    return text ? { word, text } : 'нужен текст ошибки';
  }
  if (word === 'hint') return { word };
  const keys = KEYS_OF[word ?? ''];
  if (!keys) return 'не разобрал команду';
  const isAnother = word === 'add' && args.includes('--another');
  const another = isAnother || undefined;
  const rest = isAnother ? args.filter((arg) => arg !== '--another') : args;
  const read = readKeys(rest, keys, TRAP_KEYS);
  if (typeof read === 'string') return read;
  const { said, words } = read;
  const [first] = words;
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

const DEED_KEYS = [
  ...(['project', 'in', 'id', 'name', 'text', 'result', 'check'] as const),
  ...(['due', 'why', 'ready', 'where', 'words'] as const),
];
type DeedKey = (typeof DEED_KEYS)[number];
type DeedForm = {
  readonly keys: readonly DeedKey[];
  readonly needs?: readonly DeedKey[];
};
/** Ключи каждой команды; `--project` есть у всех. */
const DEED_FORMS: Readonly<Record<string, DeedForm>> = {
  deeds: { keys: [] },
  'goal add': {
    keys: ['result', 'check', 'due', 'in', 'id'],
    needs: ['result'],
  },
  'goal start': { keys: [] },
  'goal change': { keys: ['name', 'result', 'check', 'due', 'why'] },
  'goal submit': { keys: ['ready', 'where'], needs: ['ready', 'where'] },
  'goal cancel': { keys: ['why'], needs: ['why'] },
  'goal accept': { keys: ['words'], needs: ['words'] },
  'goal return': { keys: ['why'], needs: ['why'] },
  'task add': { keys: ['in', 'due', 'id'] },
  'task change': { keys: ['text', 'due'] },
  'task done': { keys: ['words'] },
  'task cancel': { keys: ['why'], needs: ['why'] },
};

/** Команда о делах или причина отказа. */
function readDeed(
  word: DeedCommand['word'],
  args: readonly string[],
): DeedCommand | string {
  const [act = '', ...others] = word === 'deeds' ? ['', ...args] : args;
  const form = DEED_FORMS[`${word} ${act}`.trim()];
  if (!form) return 'не разобрал команду';
  const keys = [...form.keys, 'project' as const];
  const read = readKeys(others, keys, DEED_KEYS);
  if (typeof read === 'string') return read;
  const first = read.words[0]?.trim() ?? '';
  if (act === 'add' && !first) {
    return word === 'goal' ? 'нужно имя цели' : 'нужен текст: что сделать';
  }
  if ((act !== 'add' && word !== 'deeds') || first) {
    const isId = act === 'add' || /^[0-9a-f-]{4,36}$/i.test(first);
    if (!isId) return 'нужен id, как 3f2a91c0: его покажет polis deeds';
  }
  const absent = form.needs?.find((key) => !read.said[key]);
  if (absent) return `нужен --${absent}`;
  const said = Object.fromEntries(
    Object.entries(read.said).map(([key, values]) => [key, values.at(-1)]),
  );
  return { word, act, first, said, args: [word, ...args] };
}

/** Что просят или отказ: причина и подсказка. */
function readCommand(args: readonly string[]): Command | string {
  const [word] = args;
  const isHelp = ['--help', '-h'].includes(args.at(-1) ?? '');
  if (word === 'deeds' || word === 'goal' || word === 'task') {
    const isBare = word !== 'deeds' && args.length === 1;
    if (isHelp || isBare || args[1] === 'help') {
      return { word: 'help', text: DEEDS_HELP };
    }
    const deed = readDeed(word, args.slice(1));
    return typeof deed === 'string'
      ? `${deed}\n\n${DEEDS_HELP}`
      : { word: 'deed', deed };
  }
  if (args[0] !== 'trap') {
    const command = readWork(args);
    return typeof command === 'string' ? `${command}\n\n${HELP}` : command;
  }
  if (isHelp || [undefined, 'help'].includes(args[1])) {
    return { word: 'help', text: TRAP_HELP };
  }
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
      options: { project: text, blocker: text, help },
      allowPositionals: true,
    });
    const [word, said, ...rest] = positionals;
    if (values.help || word === 'help') return { word: 'help', text: HELP };
    if (word === 'projects') return { word };
    if (word === 'work') {
      if (!said?.trim()) return 'нужен текст';
      if (rest.length > 0) return 'текст — в кавычках, одной строкой';
      const { project, blocker } = values;
      return { word, said: { text: said, project, blocker } };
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
  const config = await readConfig(join(home, CONFIG_FILE));
  if (typeof config === 'string') {
    // Хук молчит при любой беде: иначе агент видел бы её после каждой ошибки.
    if (command.word === 'trap' && command.trap.word === 'hint') return 0;
    fail(`настройка: ${config}`);
    return EXIT_CONFIG;
  }
  if (command.word === 'trap') {
    return new TrapDesk({ ...machine, config }).run(command.trap);
  }
  try {
    if (command.word === 'deed') {
      return await new DeedDesk({ ...machine, config }).run(command.deed);
    }
    const desk = new AgentDesk({ ...machine, config });
    if (command.word === 'work') return await desk.work(command.said);
    if (command.word === 'projects') return await desk.projects();
  } catch (error) {
    if (!(error instanceof GitSilent)) throw error;
    fail('git не ответил: повтори команду');
    return 1;
  }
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
