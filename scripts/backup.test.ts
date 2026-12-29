import { Database } from 'bun:sqlite';
import { expect, it } from 'bun:test';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { testUuid, useTempDir } from 'dmg-core/testing';

const COMPANY = testUuid('company');
const dir = useTempDir('backup-');

/** SDK снимков живёт на сервере; здесь — ровно то, что зовёт скрипт. */
const SDK = `
bc_begin() { :; }
bc_new_snapshot() {
  local snap="db-backups/$(find db-backups -mindepth 1 -maxdepth 1 2>/dev/null | wc -l)"
  mkdir -p "$snap/data" && echo "$snap"
}
bc_finalize() { echo '{"files":[{"path":"data/polis.polis.json"}]}' > "$1/manifest.json"; }
bc_verify_snapshot() { :; }
`;

/** База с этими таблицами; скрипт читает в ней только номера. */
const database = (name: string, ...tables: string[]) => {
  mkdirSync(join(dir().path, 'data'), { recursive: true });
  const db = new Database(join(dir().path, 'data', name));
  for (const table of tables) {
    db.run(`CREATE TABLE ${table} (uuid TEXT PRIMARY KEY)`);
    db.run(`INSERT INTO ${table} VALUES (?)`, [COMPANY]);
  }
  db.close();
};

/** Копия скрипта над своим каталогом данных. */
async function backup(): Promise<{ code: number | null; said: string }> {
  const root = dir().path;
  mkdirSync(join(root, 'scripts'), { recursive: true });
  cpSync(join(import.meta.dir, 'backup.sh'), join(root, 'scripts/backup.sh'));
  await Bun.write(join(root, 'sdk/lib/backup-contract.sh'), SDK);
  await Bun.write(
    join(root, 'data/polis.polis.json'),
    JSON.stringify([{ uuid: COMPANY }]),
  );
  const run = Bun.spawnSync(['bash', join(root, 'scripts/backup.sh')], {
    env: { ...process.env, BACKUP_SDK_DIR: join(root, 'sdk') },
    stdin: 'ignore',
  });
  return { code: run.exitCode, said: `${run.stdout}${run.stderr}` };
}

it('час назван раньше первого отчёта, таблицы отчётов нет — снимок есть', async () => {
  database('reports.db', 'companyDay');
  const { code, said } = await backup();
  expect(said).toContain('отчётов — 0');
  expect(code).toBe(0);
});

it('отчёты считает, а часы, недели, итоги и метки — нет', async () => {
  const inner = [
    'companyDay',
    'companyWeek',
    'daySummary',
    'reportingMark',
    'weekReport',
  ];
  const tables = [...inner, 'report'];
  database('reports.db', ...tables);
  expect((await backup()).said).toContain('отчётов — 1');
});

it('ловушки входят в снимок; пропали строка или вся база — отказ, снимка нет', async () => {
  const traps = join(dir().path, 'data/traps.db');
  database('traps.db', 'trap');
  expect((await backup()).said).toContain('ловушек — 1');
  expect(existsSync(join(dir().path, 'db-backups/0/data/traps.db'))).toBe(true);

  const db = new Database(traps);
  db.run('DELETE FROM trap');
  db.close();
  const emptied = await backup();
  expect(emptied.said).toContain('ловушек — 1. docs/guides/restore.md');
  expect(emptied.code).toBe(1);

  rmSync(traps);
  const { code, said } = await backup();
  expect(said).toContain('пропал data/traps.db');
  expect(code).toBe(1);
  expect(readdirSync(join(dir().path, 'db-backups'))).toEqual(['0']);
});

it('ловушек ещё нет: база не появилась — снимок есть', async () => {
  mkdirSync(join(dir().path, 'data'));
  expect(await backup()).toMatchObject({ code: 0 });
  expect(existsSync(join(dir().path, 'data/traps.db'))).toBe(false);
});
