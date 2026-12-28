import { expect, it } from 'bun:test';
import { cpSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CompanyDaySqliteRepo, ReportSqliteRepo } from '@polis/be-reports';
import { CompanyDayAr, ReportAr } from '@polis/domain/reports';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';

const [COMPANY, ANNA] = [testUuid('company'), testUuid('anna')];
const dir = useTempDir('backup-');

/** SDK снимков живёт на сервере; здесь — ровно то, что зовёт скрипт. */
const SDK = `
bc_begin() { :; }
bc_new_snapshot() { mkdir -p db-backups/1/data && echo db-backups/1; }
bc_finalize() { echo '{"files":[{"path":"data/polis.polis.json"}]}' > "$1/manifest.json"; }
bc_verify_snapshot() { :; }
`;

const reports = () => {
  mkdirSync(join(dir().path, 'data'));
  return join(dir().path, 'data/reports.db');
};
const nameHour = async (path: string) => {
  const day = expectOk(CompanyDayAr.create(COMPANY, 0));
  expectOk(day.setTime({ hour: 19, timeZone: 'Asia/Oral' }, ANNA, 0));
  await new CompanyDaySqliteRepo(path).save(day);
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
  await nameHour(reports());
  const { code, said } = await backup();
  expect(said).toContain('отчётов — 0');
  expect(code).toBe(0);
});

it('отчёты считает, а часы — нет', async () => {
  const path = reports();
  await nameHour(path);
  const place = { uuid: testUuid('report'), polisId: COMPANY };
  const input = { ...place, day: '2027-01-10', text: 'Макет' };
  const report = expectOk(ReportAr.create(input, ANNA, 0));
  await new ReportSqliteRepo(path).save(report);
  expect((await backup()).said).toContain('отчётов — 1');
});
