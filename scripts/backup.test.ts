import { Database } from 'bun:sqlite';
import { expect, it } from 'bun:test';
import { cpSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { testUuid, useTempDir } from 'dmg-core/testing';

const COMPANY = testUuid('company');
const dir = useTempDir('backup-');

/** SDK снимков живёт на сервере; здесь — ровно то, что зовёт скрипт. */
const SDK = `
bc_begin() { :; }
bc_new_snapshot() { mkdir -p db-backups/1/data && echo db-backups/1; }
bc_finalize() { echo '{"files":[{"path":"data/polis.polis.json"}]}' > "$1/manifest.json"; }
bc_verify_snapshot() { :; }
`;

/** База отчётов с этими таблицами; скрипт читает в ней только номера. */
const reports = (...tables: string[]) => {
  mkdirSync(join(dir().path, 'data'));
  const db = new Database(join(dir().path, 'data/reports.db'));
  for (const table of tables) {
    db.run(`CREATE TABLE ${table} (uuid TEXT PRIMARY KEY)`);
    db.run(`INSERT INTO ${table} VALUES (?)`, [COMPANY]);
  }
  db.close();
};

/** Копия скрипта над своим каталогом данных. */
async function backup(): Promise<{ code: number | null; said: string }> {
  const root = dir().path;
  mkdirSync(join(root, 'scripts'));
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
  reports('companyDay');
  const { code, said } = await backup();
  expect(said).toContain('отчётов — 0');
  expect(code).toBe(0);
});

it('отчёты считает, а часы, итоги и метки — нет', async () => {
  reports('companyDay', 'daySummary', 'reportingMark', 'report');
  expect((await backup()).said).toContain('отчётов — 1');
});
