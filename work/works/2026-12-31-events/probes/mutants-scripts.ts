/**
 * Проба фазы 4: поломки `backup.sh` и `deploy.sh`, которых `dmg-core mutate`
 * не порождает, — всё, что знает о базе мероприятий. Каждая должна уронить
 * тест. Работает во временной копии каталога `scripts`, остальное — ссылками.
 *
 *   nice bun work/works/2026-12-31-events/probes/mutants-scripts.ts
 */
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '../../../..');
const [BACKUP, DEPLOY] = ['backup.sh', 'deploy.sh'];

/** Имя, файл, что заменить, на что; вхождений несколько — ломается каждое, по одному. */
const MUTANTS: [string, string, string, string][] = [
  ['таблица базы не названа', BACKUP, ', "activities.db": "activity"', ''],
  ['базы нет в списках', BACKUP, ' "$ACTIVITIES"; do', '; do'],
  ['не посчитана', BACKUP, ' "$ACTIVITIES" 2>/dev/null', ' 2>/dev/null'],
  [
    'пропажа не посчитана',
    BACKUP,
    '"$ANSWERS" "$ACTIVITIES"\n}',
    '"$ANSWERS"\n}',
  ],
  [
    'выкатка её не читает',
    DEPLOY,
    '\nawait new ActivitySqliteRepo(activities).checkRecords();',
    '',
  ],
];

const root = mkdtempSync(join(tmpdir(), 'polis-mutants-scripts-'));
/** Тесты этого скрипта; у каждого скрипта — свой файл. */
const tests = async (script: string) => {
  const file = `scripts/${script.replace('.sh', '.test.ts')}`;
  const run = Bun.spawn(['bun', 'test', '--timeout', '60000', file], {
    ...{ cwd: root, stdin: 'ignore', stdout: 'ignore', stderr: 'pipe' },
    timeout: 60_000,
  });
  const said = await new Response(run.stderr).text();
  return { code: await run.exited, said };
};

let survived = 0;
try {
  for (const name of [
    ...['backend', 'connect', 'node_modules', 'platform', 'runners'],
    ...['package.json', 'tsconfig.json', 'docs'],
  ]) {
    symlinkSync(join(ROOT, name), join(root, name));
  }
  cpSync(join(ROOT, 'scripts'), join(root, 'scripts'), { recursive: true });
  for (const { code, said } of await Promise.all([BACKUP, DEPLOY].map(tests))) {
    if (code !== 0) throw new Error(`без поломок: ${said}`);
  }
  for (const [name, file, from, to] of MUTANTS) {
    const path = join(root, 'scripts', file);
    const whole = readFileSync(path, 'utf8');
    const parts = whole.split(from);
    if (parts.length < 2) throw new Error(`нет такого места: ${name}`);
    for (let at = 1; at < parts.length; at += 1) {
      const head = parts.slice(0, at).join(from);
      writeFileSync(path, head + to + parts.slice(at).join(from));
      const { code, said } = await tests(file);
      const failed = /\(fail\) (.*)/.exec(said)?.[1];
      if (code === 0) survived += 1;
      console.log(
        `${code === 0 ? 'ВЫЖИЛ' : 'пойман'} — ${name}, место ${at}: ${failed ?? ''}`,
      );
    }
    writeFileSync(path, whole);
  }
} finally {
  rmSync(root, { recursive: true });
}
console.log(`выжило: ${survived}`);
process.exitCode = survived ? 1 : 0;
