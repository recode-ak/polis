import { Database } from 'bun:sqlite';
import { expect, it } from 'bun:test';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ActivitySqliteRepo, activitiesStore } from '@polis/be-activities';
import {
  AnswerSqliteRepo,
  questionnairesStore,
  RoundSqliteRepo,
} from '@polis/be-questionnaires';
import { ActivityAr } from '@polis/domain/activities';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';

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
  expect(emptied.said).toContain('ловушек — 1, кругов — 0');
  expect(emptied.code).toBe(1);

  rmSync(traps);
  const { code, said } = await backup();
  expect(said).toContain('пропал data/traps.db');
  expect(code).toBe(1);
  expect(readdirSync(join(dir().path, 'db-backups'))).toEqual(['0']);
});

it('анкеты: круги и ответы — два счёта; пропал ответ, круг или вся база — отказ', async () => {
  const file = join(dir().path, 'data/questionnaires.db');
  const kept = join(dir().path, 'db-backups/0/data/questionnaires.db');
  database('questionnaires.db', 'round', 'answer');
  expect((await backup()).said).toContain('кругов — 1, ответов — 1');
  expect(existsSync(kept)).toBe(true);

  for (const [table, said] of [
    ['answer', 'кругов — 0, ответов — 1, мероприятий — 0. docs/guides'],
    ['round', 'кругов — 1, ответов — 0, мероприятий — 0. docs/guides'],
  ] as const) {
    cpSync(kept, file);
    const db = new Database(file);
    db.run(`DELETE FROM ${table}`);
    db.close();
    const lost = await backup();
    expect(lost.said).toContain(said);
    expect(lost.code).toBe(1);
  }

  rmSync(file);
  const { code, said } = await backup();
  expect(said).toContain('пропал data/questionnaires.db');
  expect(code).toBe(1);
  expect(readdirSync(join(dir().path, 'db-backups'))).toEqual(['0']);
});

it('анкеты: база без единого круга, как её создаёт запуск, — в снимке уже есть', async () => {
  mkdirSync(join(dir().path, 'data'));
  const path = join(dir().path, 'data/questionnaires.db');
  const store = questionnairesStore({ path, clock: Date.now });
  new RoundSqliteRepo(store);
  new AnswerSqliteRepo(store);
  await store.commit([() => {}], []);
  const { code, said } = await backup();
  expect(said).toContain('кругов — 0, ответов — 0');
  expect(code).toBe(0);
  const kept = join(dir().path, 'db-backups/0/data/questionnaires.db');
  expect(existsSync(kept)).toBe(true);
});

/** Мероприятие с правкой, записанное тем же кодом, что у сервиса. */
async function savedActivity(): Promise<ActivityAr> {
  mkdirSync(join(dir().path, 'data'), { recursive: true });
  const { repo, store } = activitiesAt('data');
  const by = { at: Date.UTC(2027, 0, 11) };
  const about = { kind: 'project', id: COMPANY } as const;
  const said = { app: 'open-school', about, polisId: COMPANY, kind: 'review' };
  const person = { personId: COMPANY, as: { code: 'peer', label: 'сосед' } };
  const named = { uuid: testUuid('activity'), title: 'Код', people: [person] };
  const made = expectOk(ActivityAr.create({ ...said, ...named } as never, by));
  expectOk(made.edit({ title: 'Посмотри код' }, by));
  await store.commit([repo.writeOf(made)], []);
  return made;
}

/** База мероприятий в этом каталоге, как её открывает сервис. */
function activitiesAt(folder: string) {
  const path = join(dir().path, folder, 'activities.db');
  const store = activitiesStore({ path, clock: Date.now });
  return { store, repo: new ActivitySqliteRepo(store) };
}

it('мероприятия: база в снимке, и восстановленная из него читается целиком', async () => {
  const made = await savedActivity();
  const { code, said } = await backup();
  expect(said).toContain('ответов — 0, мероприятий — 1');
  expect(code).toBe(0);

  const kept = join(dir().path, 'db-backups/0/data/activities.db');
  mkdirSync(join(dir().path, 'restored'));
  cpSync(kept, join(dir().path, 'restored/activities.db'));
  const { repo } = activitiesAt('restored');
  expect(await repo.checkRecords()).toBe(1);
  expect((await repo.findById(made.uuid))?.snapshot()).toEqual(made.snapshot());
});

it('мероприятия: пропали строка или вся база — отказ, снимка нет', async () => {
  const file = join(dir().path, 'data/activities.db');
  database('activities.db', 'activity');
  expect((await backup()).code).toBe(0);

  const db = new Database(file);
  db.run('DELETE FROM activity');
  db.close();
  const emptied = await backup();
  expect(emptied.said).toContain('ответов — 0, мероприятий — 1. docs/guides');
  expect(emptied.code).toBe(1);

  rmSync(file);
  const { code, said } = await backup();
  expect(said).toContain('пропал data/activities.db');
  expect(code).toBe(1);
  expect(readdirSync(join(dir().path, 'db-backups'))).toEqual(['0']);
});

it('ловушек ещё нет: база не появилась — снимок есть', async () => {
  mkdirSync(join(dir().path, 'data'));
  expect(await backup()).toMatchObject({ code: 0 });
  expect(existsSync(join(dir().path, 'data/traps.db'))).toBe(false);
});
