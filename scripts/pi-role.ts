/**
 * Запуск роли агента через pi на DeepSeek с учётом расхода.
 *
 * Роль — `.pi/agents/<role>.md` этого репо (дописывается к системному промпту;
 * берётся отсюда и при `--cwd` в репо пакета без своих ролей), задание —
 * файл промпта. Расширения pi включены (`pi-dcp` после обновления не ломает
 * префиксный кэш); `--no-ext` отключает их — для сравнения hitRate.
 * Занятая `--label` без `--continue` — отказ (иначе pi продолжит чужую сессию
 * с тем же id); `--continue` продолжает сессию (доработка по гейту). Сторож:
 * журнал не растёт `--stall` минут (висит команда инструмента) или запуск
 * дольше `--timeout` минут — убивается pi со всем деревом потомков, код 3.
 * Вывод pi — `.cache/pi-runs/<label>.<n>.jsonl`, строка расхода —
 * `.cache/pi-runs/usage.jsonl`. Гейт после запуска гоняет orchestrator.
 *
 * Правила постановки задач: `conductor/process/deepseek.md`.
 *
 * Запуск: `bun run scripts/pi-role.ts <role> <prompt-file> [--model flash|pro] [--label <имя>] [--continue] [--cwd <каталог>] [--no-ext] [--stall <мин>] [--timeout <мин>]`.
 */

import { appendFile, mkdir, readdir, readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const MODELS: Record<string, string> = {
  flash: 'deepseek/deepseek-flash',
  pro: 'deepseek/deepseek-v4-pro',
};

/** Расход одного запуска pi по событиям `message_end` ассистента. */
export class PiUsage {
  turns = 0;
  input = 0;
  cacheRead = 0;
  output = 0;
  cost = 0;
  /** Ходы (кроме первого) с попаданием в кэш < 50% — след обрезки контекста */
  misses = 0;
  /** Последний непустой текст ассистента — отчёт роли */
  answer = '';
  /** Ошибка провайдера в последнем ходе (баланс, сеть) */
  error: string | undefined;

  static fromJsonl(text: string): PiUsage {
    const u = new PiUsage();
    for (const line of text.split('\n')) {
      const event = PiUsage.#parse(line);
      const m = event?.type === 'message_end' ? event.message : undefined;
      if (m?.role !== 'assistant') continue;
      u.turns++;
      const input = m.usage?.input ?? 0;
      const cacheRead = m.usage?.cacheRead ?? 0;
      if (u.turns > 1 && cacheRead < input) u.misses++;
      u.input += input;
      u.cacheRead += cacheRead;
      u.output += m.usage?.output ?? 0;
      u.cost += m.usage?.cost?.total ?? 0;
      u.error = m.stopReason === 'error' ? m.errorMessage : undefined;
      const answer = (m.content ?? [])
        .filter((c) => c.type === 'text')
        .map((c) => c.text ?? '')
        .join('\n');
      if (answer.trim()) u.answer = answer;
    }
    return u;
  }

  /** Доля входа из кэша, % */
  get hitRate(): number {
    const all = this.input + this.cacheRead;
    return all ? Math.round((100 * this.cacheRead) / all) : 0;
  }

  static #parse(line: string): PiEvent | undefined {
    if (!line.trim()) return undefined;
    try {
      return JSON.parse(line) as PiEvent;
    } catch {
      return undefined;
    }
  }
}

interface PiEvent {
  type?: string;
  message?: {
    role?: string;
    stopReason?: string;
    errorMessage?: string;
    usage?: {
      input?: number;
      cacheRead?: number;
      output?: number;
      cost?: { total?: number };
    };
    content?: { type: string; text?: string }[];
  };
}

/** Пределы сторожа запуска, мс */
export interface WatchLimits {
  /** Журнал pi не растёт столько — запуск завис (команда инструмента) */
  stallMs: number;
  /** Весь запуск дольше — снять */
  limitMs: number;
}

export type WatchVerdict = 'stalled' | 'timeout';

/** Сторож запуска: по размеру журнала и часам решает, снимать ли pi. */
export class RunWatch {
  #size = 0;
  #grewAt: number;

  constructor(
    private readonly limits: WatchLimits,
    private readonly startedAt: number,
  ) {
    this.#grewAt = startedAt;
  }

  verdict(now: number, size: number): WatchVerdict | undefined {
    if (size > this.#size) {
      this.#size = size;
      this.#grewAt = now;
    }
    if (now - this.startedAt > this.limits.limitMs) return 'timeout';
    if (now - this.#grewAt > this.limits.stallMs) return 'stalled';
    return undefined;
  }
}

export interface PiRunSpec {
  role: string;
  promptFile: string;
  model: string;
  label: string;
  cwd: string;
  extensions: boolean;
  /** Продолжить сессию занятой метки (доработка по гейту) */
  continuing: boolean;
  limits?: WatchLimits;
}

const MINUTE = 60_000;
const DEFAULT_LIMITS: WatchLimits = {
  stallMs: 10 * MINUTE,
  limitMs: 45 * MINUTE,
};
const WATCH_TICK_MS = 15_000;

/** Один запуск роли: собирает команду pi, сторожит, пишет вывод и строку расхода. */
export class PiRoleRun {
  readonly #root = resolve(import.meta.dir, '..');
  readonly #runs = join(this.#root, '.cache/pi-runs');

  constructor(private readonly spec: PiRunSpec) {}

  /** Метка занята (есть журналы `<label>.<n>.jsonl`) — только с `--continue`, свободная — только без */
  static checkLabel(
    label: string,
    files: readonly string[],
    continuing: boolean,
  ): void {
    const taken = files.some((f) => PiRoleRun.#isRunOf(label, f));
    if (taken && !continuing)
      throw new Error(
        `Метка ${label} занята прежней сессией pi: новая метка (с префиксом трека) или --continue для доработки`,
      );
    if (!taken && continuing)
      throw new Error(`--continue: у метки ${label} нет сессии`);
  }

  /** Файл роли — всегда из polis, а не из `cwd` (репо пакета ролей не держит) */
  get roleFile(): string {
    return join(this.#root, '.pi/agents', `${this.spec.role}.md`);
  }

  async run(): Promise<PiUsage> {
    const { role, label, model, cwd, extensions } = this.spec;
    if (!(await Bun.file(this.roleFile).exists()))
      throw new Error(`Роль не найдена: ${role} (${this.roleFile})`);
    await mkdir(join(this.#runs, 'sessions'), { recursive: true });
    const files = await readdir(this.#runs);
    PiRoleRun.checkLabel(label, files, this.spec.continuing);
    const out = join(
      this.#runs,
      `${label}.${files.filter((f) => PiRoleRun.#isRunOf(label, f)).length}.jsonl`,
    );
    const started = Date.now();
    const proc = Bun.spawn(
      [
        'pi',
        '-p',
        '--mode',
        'json',
        '--model',
        model,
        '--thinking',
        'high',
        ...(extensions ? [] : ['--no-extensions']),
        '--session-dir',
        join(this.#runs, 'sessions'),
        '--session-id',
        label,
        '--append-system-prompt',
        this.roleFile,
        await readFile(this.spec.promptFile, 'utf8'),
      ],
      { cwd, stdout: Bun.file(out), stderr: 'pipe' },
    );
    const watched = await this.#watch(proc, out, started);
    const code = watched ?? (await proc.exited);
    const usage = PiUsage.fromJsonl(await readFile(out, 'utf8'));
    const row = {
      at: new Date().toISOString(),
      label,
      role,
      model,
      ext: extensions,
      secs: Math.round((Date.now() - started) / 1000),
      code,
      turns: usage.turns,
      input: usage.input,
      cacheRead: usage.cacheRead,
      output: usage.output,
      hitRate: usage.hitRate,
      misses: usage.misses,
      cost: Number(usage.cost.toFixed(4)),
      error: usage.error,
    };
    await appendFile(
      join(this.#runs, 'usage.jsonl'),
      `${JSON.stringify(row)}\n`,
    );
    console.log(JSON.stringify(row));
    if (watched) throw new WatchedOut(watched, usage);
    return usage;
  }

  /** Ждёт pi под сторожем; снят — вердикт, вышел сам — undefined */
  async #watch(
    proc: Bun.Subprocess,
    out: string,
    started: number,
  ): Promise<WatchVerdict | undefined> {
    const watch = new RunWatch(this.spec.limits ?? DEFAULT_LIMITS, started);
    let exited = false;
    proc.exited.then(() => {
      exited = true;
    });
    while (!exited) {
      await Promise.race([proc.exited, Bun.sleep(WATCH_TICK_MS)]);
      if (exited) return undefined;
      const size = (await stat(out).catch(() => undefined))?.size ?? 0;
      const verdict = watch.verdict(Date.now(), size);
      if (verdict) {
        // дерево, а не группа: bash-инструмент pi уводит команды в свою группу
        ProcessTree.now().kill(proc.pid);
        await proc.exited;
        return verdict;
      }
    }
    return undefined;
  }

  static #isRunOf(label: string, file: string): boolean {
    return (
      file.startsWith(`${label}.`) &&
      /^\d+\.jsonl$/.test(file.slice(label.length + 1))
    );
  }
}

/** Дерево процессов по `ppid`: снять pi вместе с командами его инструментов. */
export class ProcessTree {
  constructor(
    private readonly table: readonly { pid: number; ppid: number }[],
  ) {}

  /** Снимок `ps` — до убийства, пока `ppid` потомков не переписан */
  static now(): ProcessTree {
    const ps = Bun.spawnSync(['ps', '-eo', 'pid=,ppid=']).stdout.toString();
    return new ProcessTree(
      ps
        .trim()
        .split('\n')
        .map((line) => line.trim().split(/\s+/).map(Number))
        .map(([pid = 0, ppid = 0]) => ({ pid, ppid })),
    );
  }

  /** Потомки `root` на любой глубине; листья раньше родителей */
  descendants(root: number): number[] {
    const order: number[] = [];
    for (const { pid } of this.table.filter((p) => p.ppid === root)) {
      order.push(...this.descendants(pid), pid);
    }
    return order;
  }

  /** SIGKILL потомкам и корню */
  kill(root: number): void {
    for (const pid of [...this.descendants(root), root]) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // уже вышел
      }
    }
  }
}

/** Запуск снят сторожем: расход уже записан, сессию продолжает `--continue` */
export class WatchedOut extends Error {
  constructor(
    readonly verdict: WatchVerdict,
    readonly usage: PiUsage,
  ) {
    super(
      verdict === 'stalled'
        ? 'pi снят сторожем: журнал не растёт (зависла команда инструмента?)'
        : 'pi снят сторожем: превышен общий предел времени',
    );
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const opt = (name: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args.splice(i, 2)[1] : undefined;
  };
  const flag = (name: string) => {
    const i = args.indexOf(`--${name}`);
    if (i >= 0) args.splice(i, 1);
    return i >= 0;
  };
  const minutes = (name: string, fallback: number) =>
    Number(opt(name) ?? fallback) * MINUTE;
  const model = MODELS[opt('model') ?? 'flash'];
  const label = opt('label');
  const cwd = resolve(opt('cwd') ?? '.');
  const limits = {
    stallMs: minutes('stall', DEFAULT_LIMITS.stallMs / MINUTE),
    limitMs: minutes('timeout', DEFAULT_LIMITS.limitMs / MINUTE),
  };
  const extensions = !flag('no-ext');
  const continuing = flag('continue');
  const [role, promptFile] = args;
  if (!role || !promptFile || !model) {
    console.error(
      'Использование: bun run scripts/pi-role.ts <role> <prompt-file> [--model flash|pro] [--label <имя>] [--continue] [--cwd <каталог>] [--no-ext] [--stall <мин>] [--timeout <мин>]',
    );
    process.exit(1);
  }
  try {
    const usage = await new PiRoleRun({
      role,
      promptFile: resolve(promptFile),
      model,
      label: label ?? `${role}-${Date.now()}`,
      cwd,
      extensions,
      continuing,
      limits,
    }).run();
    if (usage.error) console.error(`Ошибка провайдера: ${usage.error}`);
    console.log('--- отчёт роли ---');
    console.log(usage.answer);
    process.exit(usage.error ? 2 : 0);
  } catch (e) {
    if (!(e instanceof WatchedOut)) throw e;
    console.error(e.message);
    console.log('--- последний текст роли ---');
    console.log(e.usage.answer);
    process.exit(3);
  }
}
