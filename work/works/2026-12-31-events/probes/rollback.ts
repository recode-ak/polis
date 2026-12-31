/**
 * Проба фазы 4: выкатка, возврат и повторный выход — настоящими процессами
 * сервиса, снимками и проверкой чтения обеих версий. Данные вымышленные, во
 * временном каталоге. pm2, git и SDK снимков здесь нет: шаги `deploy.sh`
 * вокруг них проба не проверяет.
 *
 * Прежняя версия — каталог с её кодом и её `node_modules`:
 *
 *   git archive 038fd0be | tar -x -C <каталог>
 *   bun work/works/2026-12-31-events/probes/rollback.ts <каталог>
 */
import { Database } from 'bun:sqlite';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { testUuid } from 'dmg-core/testing';
import { ActivitiesModuleDef } from 'open-polis/activities';
import { person } from 'open-users/connect';
import { consumer } from '../../../../connect/src/consumer.fixture';

const NEW = resolve(import.meta.dir, '../../../..');
const OLD = resolve(process.argv[2] ?? '');
if (!process.argv[2] || !existsSync(join(OLD, 'scripts/deploy.sh'))) {
  throw new Error('назови каталог с кодом прежней версии');
}
const root = mkdtempSync(join(tmpdir(), 'polis-rollback-'));
const DATA = join(root, 'data');
const BASE = join(DATA, 'activities.db');
const M = ActivitiesModuleDef.name;
const [ANNA, VERA, MARK] = [testUuid(1), testUuid(2), testUuid(3)];
const [projectId, activityId] = [testUuid('goal'), testUuid('activity')];

let step = 0;
/** Шаг пробы: сошлось — строка, нет — конец. */
const check = (what: string, right: boolean, seen: unknown = '') => {
  step += 1;
  const shown = typeof seen === 'string' ? seen.trim() : JSON.stringify(seen);
  console.log(`${step}. ${right ? 'да' : 'НЕТ'} — ${what} ${shown}`);
  if (!right) throw new Error(`не сошлось: ${what}`);
};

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

/** Код этой версии встаёт рядом с данными, как после `git checkout`. */
function put(version: string): void {
  for (const name of ['backend', 'node_modules', 'platform', 'scripts']) {
    rmSync(join(root, name), { recursive: true, force: true });
  }
  for (const name of ['backend', 'node_modules', 'platform']) {
    symlinkSync(join(version, name), join(root, name));
  }
  cpSync(join(version, 'scripts'), join(root, 'scripts'), { recursive: true });
}

function bash(...args: string[]) {
  const run = Bun.spawnSync(['bash', ...args], {
    env: { ...process.env, BACKUP_SDK_DIR: join(root, 'sdk') },
    cwd: root,
    stdin: 'ignore',
  });
  return { code: run.exitCode, said: `${run.stdout}${run.stderr}` };
}
const backup = (why = 'pre-deploy') => bash('scripts/backup.sh', why);
const readable = () =>
  bash(
    '-c',
    `eval "$(sed -n '/^readable()/,/^}/p' scripts/deploy.sh)"; BUN=bun; readable`,
  );

const { USERS_URL: _, FEED_URL: __, INTAKE_PORT: ___, ...clean } = process.env;
const env = { ...clean, APP_DATA_DIR: DATA, APP_MODE: 'development' };

/** Настоящий сервис этой версии; ждёт строку с адресом. */
async function serve(version: string) {
  const main = join(version, 'runners/service/src/main.ts');
  const proc = Bun.spawn(['bun', main], {
    ...{ env: { ...env, APP_PORT: '0' }, cwd: root },
    ...{ stdin: 'ignore', stdout: 'pipe', stderr: 'inherit' },
  });
  const { value } = await proc.stdout.getReader().read();
  const url = /http:\S+\d/.exec(new TextDecoder().decode(value))?.[0];
  if (!url) throw new Error('сервис не поднялся');
  const health = await (await fetch(`${url}/health`)).text();
  return { proc, url, health, app: consumer({ url, app: 'open-school' }) };
}

type Live = Awaited<ReturnType<typeof serve>>;
type Result = { ok: boolean; value?: unknown; error?: { code: string } };
const must = async (res: Promise<unknown>) => {
  const { ok, value, error } = (await res) as Result;
  if (!ok) throw new Error(`отказ: ${error?.code}`);
  return value as Record<string, unknown>;
};
const code = async (res: Promise<unknown>) =>
  ((await res) as Result).error?.code ?? 'принято';
const act = (uc: string, input: object) =>
  must(live?.app.pass(M, uc, { activityId, ...input }, ANNA) as never);
const get = () =>
  must(live?.app.ask(M, 'getActivity', { activityId }) as never);
const count = () =>
  must(
    live?.app.ask(M, 'countActivities', { personIds: [VERA, MARK] }) as never,
  );
const same = (a: unknown, b: unknown) => Bun.deepEquals(a, b, true);

let live: Live | undefined;
const up = async (version: string) => {
  live = await serve(version);
  return live;
};
const down = async () => {
  live?.proc.kill('SIGTERM');
  await live?.proc.exited;
  live = undefined;
};

/** Рецепт `restore.md`: строка мероприятия и его люди — из снимка. */
function restoreRow(snap: string): number {
  const db = new Database(BASE);
  db.run('ATTACH ? AS snap', [join(root, snap, 'data/activities.db')]);
  const { state } = db
    .query('SELECT state FROM snap.activity WHERE uuid = ?')
    .get(activityId) as { state: string };
  JSON.parse(state);
  const { changes } = db.run(
    'REPLACE INTO activity SELECT * FROM snap.activity WHERE uuid = ?',
    [activityId],
  );
  db.run('DELETE FROM person WHERE activity = ?', [activityId]);
  db.run('INSERT INTO person SELECT * FROM snap.person WHERE activity = ?', [
    activityId,
  ]);
  db.close();
  return changes;
}

try {
  mkdirSync(join(root, 'sdk/lib'), { recursive: true });
  mkdirSync(join(root, 'db-backups'));
  await Bun.write(join(root, 'sdk/lib/backup-contract.sh'), SDK);
  const people = [ANNA, VERA, MARK].map((uuid, at) =>
    person({ uuid, name: `Человек ${at}`, telegramId: at + 1 }),
  );
  await Bun.write(join(DATA, 'users.json'), JSON.stringify(people));

  console.log('— прежняя версия');
  put(OLD);
  const place = { name: 'Мастерская', leaderId: ANNA, basis: 'Проба' };
  const made = Bun.spawnSync(
    [
      ...['bun', join(OLD, 'runners/cli/src/main.ts'), 'call'],
      ...['polis.registerPolis', '--user', ANNA, '--input'],
      JSON.stringify({ ...place, ownerApp: 'open-school' }),
    ],
    { env, cwd: root, stdin: 'ignore' },
  );
  const { polisId } = JSON.parse(made.stdout.toString()).value;
  await up(OLD);
  const goal = { projectId, polisId, name: 'Станок', result: 'Работает' };
  await must(
    live?.app.alone('projects', 'createProject', {
      ...goal,
      managerId: ANNA,
    }) as never,
  );
  check('базы мероприятий нет', !existsSync(BASE));

  console.log('— первая выкатка');
  const first = backup();
  check('снимок прежней версии', first.code === 0, first.said);
  put(NEW);
  const read = readable();
  check('новая данные читает', read.code === 0 && read.said === '', read.said);
  check('базы от чтения не появилось', !existsSync(BASE));
  await down();
  await up(NEW);
  check('сервис поднялся', live?.health === 'компаний — 1', live?.health);
  check('и завёл базу', existsSync(BASE));

  const as = { code: 'peer', label: 'сосед' };
  await act('openActivity', {
    ...{ about: { kind: 'project', id: projectId }, kind: 'inspection' },
    ...{ title: 'Осмотр' },
    people: [VERA, MARK].map((personId) => ({ personId, as })),
  });
  const task = { kind: 'inspection', key: activityId };
  // Приложение на прежнем теге: его договор и его ядро, сервис — новый.
  const past: { consumer: typeof consumer } = await import(
    join(OLD, 'connect/src/consumer.fixture.ts')
  );
  const former = past.consumer({ url: live?.url ?? '', app: 'open-school' });
  await must(
    former.alone('projects', 'openAppTask', {
      ...{ ...task, refs: {}, text: 'Осмотри', personIds: [VERA], polisId },
    }) as never,
  );
  const seen = await must(former.ask('projects', 'getProject', { projectId }));
  check('приложение на прежнем теге работает', seen.name === goal.name);
  await act('markActivity', { personId: VERA, state: 'taken' });
  const [before, counted] = [await get(), await count()];
  const second = backup();
  const inside = 'мероприятий — 1';
  check('в снимке оно есть', second.said.includes(inside), second.said);
  const full = 'db-backups/1';
  check('снимок — второй', existsSync(join(root, full, 'data/activities.db')));

  console.log('— снимок с числом, как в листе выкатки');
  const manual = backup('manual');
  const told = manual.said
    .trim()
    .endsWith(`Данные те же, что в снимке ${full}`);
  check('данные те же — код 10, без числа', manual.code === 10 && told);
  const verified = bash('scripts/backup.sh', '--verify', full);
  check('число говорит --verify', verified.said.includes(inside));
  const aside = 'db-backups.2026-12-31';
  const saved = bash(
    '-c',
    `mkdir -p ${aside} && cp -a ${full} ${aside}/ && diff -r ${full} ${aside}/1`,
  );
  check('отложен целиком', saved.code === 0 && saved.said === '', saved.said);

  console.log('— возврат на прежнюю');
  put(OLD);
  const back = readable();
  check('прежняя данные читает', back.code === 0, back.said);
  await down();
  const bytes = () => Bun.hash(readFileSync(BASE));
  const kept = bytes();
  await up(OLD);
  check('сервис поднялся', live?.health === 'компаний — 1', live?.health);
  const input = { activityId, personId: VERA, state: 'done' };
  const refused = await code(
    live?.app.pass(M, 'markActivity', input, ANNA) as never,
  );
  check('на вызов — отказ', refused === 'OPERATION_NOT_FOUND', refused);
  await must(
    live?.app.alone('projects', 'closeAppTask', {
      ...{ ...task, outcome: 'done' },
    }) as never,
  );
  check('задачу приложение закрыло', true);
  await must(
    live?.app.alone('projects', 'completeProject', {
      ...{ projectId, words: 'Работает' },
    }) as never,
  );
  check('и цель тоже', true);
  const third = backup();
  check(
    'снимок прежней — без базы и без жалобы',
    third.code === 0 &&
      !existsSync(join(root, 'db-backups/2', BASE.slice(root.length))),
    third.said,
  );
  check('базу прежняя не тронула', bytes() === kept);

  console.log('— снова новая');
  put(NEW);
  check('данные читает', readable().code === 0);
  await down();
  await up(NEW);
  check('мероприятие то же', same(await get(), before));
  check('и счёт тот же', same(await count(), counted), counted);
  await act('markActivity', { personId: VERA, state: 'done' });
  const ended = await act('closeActivity', { outcome: 'done' });
  check('закончить можно и у закрытой цели', ended.closed !== undefined, ended);
  const fourth = backup();
  check('снова в снимке', fourth.said.includes(inside), fourth.said);

  console.log('— испорченная строка, рецепт restore.md');
  const now = new Database(BASE);
  now.run("UPDATE activity SET state = json_remove(state, '$.uuid')");
  now.run('DELETE FROM person WHERE person = ?', [MARK]);
  now.close();
  const bad = readable();
  const named = bad.said.includes(`Мероприятие ${activityId}`);
  const line = bad.said.split('\n').find((said) => said.includes('Меропр'));
  check('выкатка называет его', bad.code !== 0 && named, line);
  check('вернулась одна строка', restoreRow(`${aside}/1`) === 1);
  check('читается', readable().code === 0);
  check('мероприятие — как в снимке', same(await get(), before));
  check('и люди', same(await count(), counted));

  console.log('— база пропала, пока работала прежняя');
  await down();
  put(OLD);
  await up(OLD);
  await must(
    live?.app.alone('projects', 'createProject', {
      ...{ ...goal, projectId: testUuid('next'), name: 'Склад' },
      managerId: ANNA,
    }) as never,
  );
  check('снимок прежней', backup().code === 0);
  await down();
  for (const name of readdirSync(DATA)) {
    if (name.startsWith('activities.db')) rmSync(join(DATA, name));
  }
  put(NEW);
  check('новая данные читает и пропажи не видит', readable().code === 0);
  await up(NEW);
  const silent = backup();
  check(
    'снимок пропажи не заметил',
    silent.code === 0 && silent.said.includes('мероприятий — 0'),
    silent.said,
  );
} finally {
  await down();
  rmSync(root, { recursive: true });
}
