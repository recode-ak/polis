/**
 * Гейт качества после работы агента: проверяет только затронутые пакеты.
 *
 * Изменённые пути (`git status`) → пакеты workspace + транзитивно зависимые →
 * `bun run check` в каждом. Корневые конфиги и файлы вне пакетов → полный
 * `bun run check`. Только `.md` → пропуск. Красный гейт — exit 2 и хвост
 * вывода в stderr (так Claude Code возвращает ошибку субагенту). Правка
 * `state`, репозиториев и снимков — подсказка про `dmg-data-keeper`.
 * Пакеты проверяются не больше `AGENT_GATE_JOBS` одновременно (по умолчанию
 * `DEFAULT_JOBS`): `check` пакета — `tsc` и тесты, 0,4–1 ГБ каждый, и все
 * пакеты сразу на машине 8 ГБ исчерпывают память (замер —
 * `conductor/process/environments.md`, «Память»).
 *
 * Запуск: `bun run scripts/agent-gate.ts`.
 */

import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export interface Workspace {
  /** Имя пакета из package.json */
  name: string;
  /** Каталог относительно корня, без завершающего `/` */
  dir: string;
  /** Имена всех зависимостей (dependencies + devDependencies) */
  deps: string[];
  /** Есть ли в пакете скрипт `check` */
  hasCheck: boolean;
}

export type GatePlan =
  | { kind: 'skip'; reason: string }
  | { kind: 'full'; reason: string }
  | { kind: 'packages'; dirs: string[] };

export interface RunOutput {
  ok: boolean;
  output: string;
}

/** Запуск `bun run check` в каталоге `cwd` относительно корня */
export type Runner = (cwd: string) => Promise<RunOutput>;

export interface GateResult {
  code: 0 | 2;
  stdout: string;
  stderr: string;
}

/** `.md` в этих каталогах — источник и копии ролей, их сверяет `agents:check` */
const AGENT_DIRS = ['.agents-core/', '.claude/agents/', '.pi/agents/'];

/** Сколько последних строк вывода упавшей проверки отдавать агенту */
export const TAIL_LINES = 60;

/** Разбор `git status --porcelain -z`: переименование даёт оба пути */
export function parseStatus(out: string): string[] {
  const tokens = out.split('\0').filter((t) => t !== '');
  const paths: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const entry = tokens[i] as string;
    const status = entry.slice(0, 2);
    paths.push(entry.slice(3));
    if (status.includes('R') || status.includes('C')) {
      const orig = tokens[++i];
      if (orig !== undefined) paths.push(orig);
    }
  }
  return paths;
}

function isAgentFile(path: string): boolean {
  return AGENT_DIRS.some((dir) => path.startsWith(dir));
}

function ownerOf(path: string, workspaces: Workspace[]): Workspace | undefined {
  return workspaces.find((w) => path.startsWith(`${w.dir}/`));
}

/** Пакеты, зависящие от исходных (включая сами исходные), по workspace-зависимостям */
function withDependents(start: Workspace[], all: Workspace[]): Workspace[] {
  const seen = new Set(start.map((w) => w.name));
  const queue = [...start];
  while (queue.length > 0) {
    const current = queue.shift() as Workspace;
    for (const w of all) {
      if (!seen.has(w.name) && w.deps.includes(current.name)) {
        seen.add(w.name);
        queue.push(w);
      }
    }
  }
  return all.filter((w) => seen.has(w.name));
}

/** Изменённые пути → что прогонять */
export function planGate(paths: string[], workspaces: Workspace[]): GatePlan {
  const relevant = paths.filter((p) => !p.endsWith('.md') || isAgentFile(p));
  if (relevant.length === 0) {
    return {
      kind: 'skip',
      reason:
        paths.length === 0 ? 'нет изменений' : 'изменены только .md-файлы',
    };
  }

  const touched = new Set<Workspace>();
  for (const path of relevant) {
    const owner = ownerOf(path, workspaces);
    if (!owner) return { kind: 'full', reason: `${path} вне пакетов` };
    if (!owner.hasCheck) {
      return { kind: 'full', reason: `в ${owner.dir} нет скрипта check` };
    }
    touched.add(owner);
  }

  const targets = withDependents([...touched], workspaces);
  const unchecked = targets.find((w) => !w.hasCheck);
  if (unchecked) {
    return { kind: 'full', reason: `в ${unchecked.dir} нет скрипта check` };
  }
  return { kind: 'packages', dirs: targets.map((w) => w.dir).sort() };
}

/** Последние `n` строк текста */
export function tail(text: string, n: number): string {
  const lines = text.trimEnd().split('\n');
  return lines.slice(-n).join('\n');
}

/** Сколько проверок пакетов идёт одновременно, если не задано иное */
export const DEFAULT_JOBS = 2;

/** Число одновременных проверок: `AGENT_GATE_JOBS` (целое ≥ 1) или `DEFAULT_JOBS` */
export function gateJobs(env: Record<string, string | undefined>): number {
  const jobs = Number(env.AGENT_GATE_JOBS);
  return Number.isInteger(jobs) && jobs >= 1 ? jobs : DEFAULT_JOBS;
}

/** Выполнить план: не больше `jobs` проверок одновременно, упавшие — в stderr */
export async function runGate(
  plan: GatePlan,
  run: Runner,
  jobs = DEFAULT_JOBS,
): Promise<GateResult> {
  if (plan.kind === 'skip') {
    return {
      code: 0,
      stdout: `agent-gate: пропуск — ${plan.reason}`,
      stderr: '',
    };
  }

  const dirs = plan.kind === 'full' ? ['.'] : plan.dirs;
  const header =
    plan.kind === 'full'
      ? `agent-gate: полный check (${plan.reason})`
      : `agent-gate: check в ${dirs.join(', ')}`;

  const results: ({ dir: string } & RunOutput)[] = [];
  const queue = [...dirs];
  const worker = async () => {
    for (let dir = queue.shift(); dir !== undefined; dir = queue.shift()) {
      results.push({ dir, ...(await run(dir)) });
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(jobs, dirs.length) }, worker),
  );
  const failed = results.filter((r) => !r.ok);
  if (failed.length === 0) {
    return { code: 0, stdout: `${header} — зелёный`, stderr: '' };
  }

  const details = failed
    .map((r) => `── ${r.dir} ──\n${tail(r.output, TAIL_LINES)}`)
    .join('\n\n');
  return {
    code: 2,
    stdout: header,
    stderr: `agent-gate: красный в ${failed.map((r) => r.dir).join(', ')}. Исправь ошибки и заверши работу снова.\n\n${details}`,
  };
}

async function readJson(path: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(path, 'utf8'));
}

/** Пакеты workspace по шаблонам `workspaces` корневого package.json */
export async function loadWorkspaces(root: string): Promise<Workspace[]> {
  const rootPkg = await readJson(join(root, 'package.json'));
  const patterns = (rootPkg.workspaces ?? []) as string[];
  const list: Workspace[] = [];
  for (const pattern of patterns) {
    const glob = new Bun.Glob(`${pattern}/package.json`);
    for await (const file of glob.scan({ cwd: root })) {
      const pkg = await readJson(join(root, file));
      const deps = {
        ...(pkg.dependencies as object | undefined),
        ...(pkg.devDependencies as object | undefined),
      };
      const scripts = (pkg.scripts ?? {}) as Record<string, string>;
      list.push({
        name: pkg.name as string,
        dir: dirname(file),
        deps: Object.keys(deps).sort(),
        hasCheck: 'check' in scripts,
      });
    }
  }
  return list;
}

/** Запуск команды с CI=true; вывод — stdout и stderr вместе */
export async function exec(cmd: string[], cwd: string): Promise<RunOutput> {
  const proc = Bun.spawn(cmd, {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, CI: 'true' },
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { ok: code === 0, output: `${stdout}\n${stderr}` };
}

/** Файлы формата хранения: `state`, репозитории, снимки контента (не тесты) */
const DATA_FILE_RE =
  /(?:(?:^|[/.-])(?:state|repo)(?:\.fake)?\.ts|-repo\.ts|content-snapshot[^/]*\.ts)$/;

/**
 * Подсказка: diff затрагивает формат хранимых записей — стоит вызвать
 * `dmg-data-keeper`. Только подсказка, код выхода гейта не меняет.
 */
export function dataKeeperHint(paths: string[]): string | undefined {
  const files = paths.filter(
    (p) => DATA_FILE_RE.test(p) && !p.endsWith('.test.ts'),
  );
  if (files.length === 0) return undefined;
  return `agent-gate: подсказка — затронут формат хранения (${files.join(', ')}); вызови dmg-data-keeper`;
}

/** Изменённые пути рабочего дерева; разбирается только stdout git */
export function changedPaths(root: string): string[] {
  const proc = Bun.spawnSync(
    ['git', 'status', '--porcelain', '-z', '--untracked-files=all'],
    { cwd: root },
  );
  if (proc.exitCode !== 0) {
    throw new Error(`git status упал: ${proc.stderr.toString()}`);
  }
  return parseStatus(proc.stdout.toString());
}

if (import.meta.main) {
  const root = process.cwd();
  const paths = changedPaths(root);
  const plan = planGate(paths, await loadWorkspaces(root));
  const result = await runGate(
    plan,
    (dir) => exec(['bun', 'run', 'check'], join(root, dir)),
    gateJobs(process.env),
  );
  if (result.stdout) console.log(result.stdout);
  if (result.stderr) console.error(result.stderr);
  const hint = dataKeeperHint(paths);
  if (hint) console.log(hint);
  process.exit(result.code);
}
