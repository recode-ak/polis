import { describe, expect, test } from 'bun:test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { TempDir } from 'dmg-core/testing';
import {
  changedPaths,
  DEFAULT_JOBS,
  dataKeeperHint,
  exec,
  type GatePlan,
  gateJobs,
  loadWorkspaces,
  parseStatus,
  planGate,
  type Runner,
  runGate,
  tail,
  type Workspace,
} from './agent-gate';

function ws(name: string, dir: string, deps: string[] = []): Workspace {
  return { name: `@polis/${name}`, dir, deps, hasCheck: true };
}

const WORKSPACES: Workspace[] = [
  ws('core', 'platform/core'),
  ws('user', 'backend/user', ['@polis/core']),
  ws('deal', 'backend/deal', ['@polis/core', '@polis/user']),
  ws('market', 'backend/market', ['@polis/user', '@polis/deal']),
  ws('web', 'runners/web'),
  ws('cli', 'runners/cli', ['@polis/market']),
];

describe('parseStatus', () => {
  test('пути из git status -z, включая новые и удалённые', () => {
    const out = ' M backend/user/a.ts\0?? platform/core/b.ts\0 D x.md\0';
    expect(parseStatus(out)).toEqual([
      'backend/user/a.ts',
      'platform/core/b.ts',
      'x.md',
    ]);
  });

  test('переименование даёт оба пути', () => {
    const out = 'R  backend/user/new.ts\0platform/core/old.ts\0';
    expect(parseStatus(out)).toEqual([
      'backend/user/new.ts',
      'platform/core/old.ts',
    ]);
  });

  test('пустой вывод — нет путей', () => {
    expect(parseStatus('')).toEqual([]);
  });
});

describe('planGate', () => {
  test('нет изменений — пропуск', () => {
    expect(planGate([], WORKSPACES).kind).toBe('skip');
  });

  test('только .md — пропуск', () => {
    const plan = planGate(
      ['conductor/tracks/x/plan.md', 'backend/user/README.md'],
      WORKSPACES,
    );
    expect(plan.kind).toBe('skip');
  });

  test('листовой пакет — только он', () => {
    const plan = planGate(['runners/web/src/a.ts'], WORKSPACES);
    expect(plan).toEqual({ kind: 'packages', dirs: ['runners/web'] });
  });

  test('пакет и транзитивно зависимые', () => {
    const plan = planGate(['backend/user/src/a.ts'], WORKSPACES);
    expect(plan).toEqual({
      kind: 'packages',
      dirs: ['backend/deal', 'backend/market', 'backend/user', 'runners/cli'],
    });
  });

  test('несколько пакетов — объединение без повторов', () => {
    const plan = planGate(
      ['backend/market/a.ts', 'backend/deal/b.ts', 'backend/market/c.ts'],
      WORKSPACES,
    );
    expect(plan).toEqual({
      kind: 'packages',
      dirs: ['backend/deal', 'backend/market', 'runners/cli'],
    });
  });

  test('корневой конфиг — полный check', () => {
    const plan = planGate(['runners/web/a.ts', 'tsconfig.json'], WORKSPACES);
    expect(plan.kind).toBe('full');
  });

  test('файл вне пакетов (scripts/) — полный check', () => {
    expect(planGate(['scripts/x.ts'], WORKSPACES).kind).toBe('full');
  });

  test('.md ролей агентов — полный check (его проверяет agents:check)', () => {
    for (const path of [
      '.agents-core/roles/dmg-reviewer.md',
      '.agents-core/common.md',
      '.claude/agents/dmg-reviewer.md',
      '.pi/agents/dmg-reviewer.md',
    ]) {
      expect(planGate([path], WORKSPACES).kind).toBe('full');
    }
  });

  test('пакет без скрипта check — полный check', () => {
    const plan = planGate(
      ['backend/tool/a.ts'],
      [{ ...ws('tool', 'backend/tool'), hasCheck: false }],
    );
    expect(plan.kind).toBe('full');
  });

  test('зависимый пакет без скрипта check — полный check', () => {
    const plan = planGate(
      ['platform/core/a.ts'],
      [
        ws('core', 'platform/core'),
        { ...ws('tool', 'backend/tool', ['@polis/core']), hasCheck: false },
      ],
    );
    expect(plan.kind).toBe('full');
  });

  test('префикс имени пакета не путается с другим пакетом', () => {
    const plan = planGate(
      ['backend/user-extra/a.ts'],
      [ws('user', 'backend/user')],
    );
    expect(plan.kind).toBe('full');
  });
});

describe('tail', () => {
  test('оставляет последние строки', () => {
    expect(tail('a\nb\nc\nd\n', 2)).toBe('c\nd');
  });

  test('короткий текст — без изменений', () => {
    expect(tail('a\nb', 10)).toBe('a\nb');
  });
});

describe('runGate', () => {
  function fakeRunner(failing: string[] = []): {
    run: Runner;
    calls: string[];
  } {
    const calls: string[] = [];
    const run: Runner = async (cwd) => {
      calls.push(cwd);
      const ok = !failing.includes(cwd);
      return { ok, output: ok ? 'ok' : `ошибка в ${cwd}\nстрока 2` };
    };
    return { run, calls };
  }

  test('пропуск — exit 0 без запусков', async () => {
    const { run, calls } = fakeRunner();
    const res = await runGate({ kind: 'skip', reason: 'нет изменений' }, run);
    expect(res.code).toBe(0);
    expect(calls).toEqual([]);
    expect(res.stdout).toContain('нет изменений');
  });

  test('полный check — запуск в корне', async () => {
    const { run, calls } = fakeRunner();
    const res = await runGate({ kind: 'full', reason: 'tsconfig.json' }, run);
    expect(res.code).toBe(0);
    expect(calls).toEqual(['.']);
  });

  test('зелёные пакеты — exit 0, все запущены', async () => {
    const { run, calls } = fakeRunner();
    const plan: GatePlan = {
      kind: 'packages',
      dirs: ['platform/core', 'backend/user'],
    };
    const res = await runGate(plan, run);
    expect(res.code).toBe(0);
    expect(calls.sort()).toEqual(['backend/user', 'platform/core']);
    expect(res.stderr).toBe('');
  });

  test('красный пакет — exit 2, в stderr имя и хвост вывода', async () => {
    const { run } = fakeRunner(['backend/user']);
    const plan: GatePlan = {
      kind: 'packages',
      dirs: ['platform/core', 'backend/user'],
    };
    const res = await runGate(plan, run);
    expect(res.code).toBe(2);
    expect(res.stderr).toContain('backend/user');
    expect(res.stderr).toContain('ошибка в backend/user');
    expect(res.stderr).not.toContain('ошибка в platform/core');
  });

  test('одновременно — не больше jobs проверок, запускаются все', async () => {
    let active = 0;
    let peak = 0;
    const calls: string[] = [];
    const run: Runner = async (cwd) => {
      calls.push(cwd);
      active++;
      peak = Math.max(peak, active);
      await Bun.sleep(5);
      active--;
      return { ok: true, output: 'ok' };
    };
    const dirs = ['a', 'b', 'c', 'd', 'e'];
    const res = await runGate({ kind: 'packages', dirs }, run, 2);
    expect(res.code).toBe(0);
    expect(peak).toBe(2);
    expect(calls.sort()).toEqual(dirs);
  });
});

describe('gateJobs', () => {
  test('по умолчанию — DEFAULT_JOBS', () => {
    expect(gateJobs({})).toBe(DEFAULT_JOBS);
  });

  test('AGENT_GATE_JOBS — целое ≥ 1', () => {
    expect(gateJobs({ AGENT_GATE_JOBS: '4' })).toBe(4);
  });

  test('неверное значение — DEFAULT_JOBS', () => {
    expect(gateJobs({ AGENT_GATE_JOBS: '0' })).toBe(DEFAULT_JOBS);
    expect(gateJobs({ AGENT_GATE_JOBS: 'много' })).toBe(DEFAULT_JOBS);
  });
});

describe('exec', () => {
  test('код возврата и вывод команды', async () => {
    const ok = await exec(['bun', '-e', 'console.log("привет")'], '.');
    expect(ok).toEqual({ ok: true, output: 'привет\n\n' });
    const bad = await exec(
      ['bun', '-e', 'console.error("сбой"); process.exit(3)'],
      '.',
    );
    expect(bad.ok).toBe(false);
    expect(bad.output).toContain('сбой');
  });
});

describe('changedPaths', () => {
  test('чистое дерево — пусто, новый файл — его путь', async () => {
    using tmp = TempDir.create('agent-gate-git-');
    const root = tmp.path;
    await exec(['git', 'init', '-q'], root);
    expect(changedPaths(root)).toEqual([]);
    await mkdir(join(root, 'backend/a'), { recursive: true });
    await writeFile(join(root, 'backend/a/x.ts'), '');
    expect(changedPaths(root)).toEqual(['backend/a/x.ts']);
  });
});

describe('dataKeeperHint', () => {
  test.each([
    'platform/domain/src/market/market.state.ts',
    'platform/domain/src/offer/state.ts',
    'backend/offer/src/offer.repo.ts',
    'backend/offer/src/offer.json-repo.ts',
    'backend/user/src/user-json-repo.ts',
    'platform/domain/src/market/content-snapshot.ts',
  ])('%s — подсказка про dmg-data-keeper', (path) => {
    expect(dataKeeperHint([path])).toContain('dmg-data-keeper');
  });

  test.each([
    'platform/domain/src/market/market.state.test.ts',
    'backend/offer/src/offer.json-repo.test.ts',
    'conductor/process/state.md',
    'backend/market/src/get-module-snapshot.uc.ts',
    'backend/market/src/create-market.uc.ts',
  ])('%s — без подсказки', (path) => {
    expect(dataKeeperHint([path])).toBeUndefined();
  });

  test('без изменений — без подсказки; в тексте перечислены пути', () => {
    expect(dataKeeperHint([])).toBeUndefined();
    expect(
      dataKeeperHint(['a/x.state.ts', 'b/y.repo.ts', 'c/z.uc.ts']),
    ).toMatch(/a\/x\.state\.ts.*b\/y\.repo\.ts/);
  });
});

describe('loadWorkspaces', () => {
  test('читает пакеты из workspaces корневого package.json', async () => {
    using tmp = TempDir.create('agent-gate-');
    const root = tmp.path;
    const pkg = async (dir: string, json: object) => {
      await mkdir(join(root, dir), { recursive: true });
      await writeFile(join(root, dir, 'package.json'), JSON.stringify(json));
    };
    await pkg('.', { workspaces: ['platform/*', 'runners/*'] });
    await pkg('platform/core', {
      name: '@polis/core',
      scripts: { check: 'x' },
    });
    await pkg('runners/cli', {
      name: '@polis/cli',
      dependencies: { '@polis/core': 'workspace:*', valibot: '^1' },
      devDependencies: { '@polis/dev': 'workspace:*' },
    });

    const list = await loadWorkspaces(root);
    expect(list.sort((a, b) => a.dir.localeCompare(b.dir))).toEqual([
      {
        name: '@polis/core',
        dir: 'platform/core',
        deps: [],
        hasCheck: true,
      },
      {
        name: '@polis/cli',
        dir: 'runners/cli',
        deps: ['@polis/core', '@polis/dev', 'valibot'],
        hasCheck: false,
      },
    ]);
  });
});
