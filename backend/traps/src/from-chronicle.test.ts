import { Database } from 'bun:sqlite';
import { expect, it } from 'bun:test';
import { testUuid, useTempDir } from 'dmg-core/testing';
import { moveTraps } from './from-chronicle';
import { PICKED } from './from-chronicle.picked';
import { TrapSqliteRepo } from './infra/trap.sqlite-repo';

const dir = useTempDir('from-chronicle-');
const NUR = testUuid('nur');
const CREATED = '2026-10-17T10:00:00.000Z';
/** После разбора 2026-12-29. */
const LATER = '2026-12-30T10:00:00.000Z';
const USED = '2026-12-01T10:00:00.000Z';
/** Выдуман. */
const SECRET = `ghp_${'x1'.repeat(18)}`;

type Entry = [id: string, kind: string, project: string | null, title: string];

/** База chronicle: только нужные таблицы и поля. */
function chronicle(
  entries: {
    row: Entry;
    status?: string;
    opened?: number;
    fix?: string;
    created?: string;
  }[],
) {
  const path = dir().file('chronicle.db');
  const db = new Database(path);
  db.run('CREATE TABLE projects (id TEXT, name TEXT)');
  db.run("INSERT INTO projects VALUES ('p', 'polis')");
  db.run(`CREATE TABLE knowledge_entries (id TEXT, kind TEXT, project_id TEXT,
    title TEXT, symptoms TEXT, cause TEXT, fix TEXT, status TEXT,
    opened INTEGER, last_used_at TEXT, created_at TEXT)`);
  db.run('CREATE TABLE knowledge_searches (source TEXT, top_id TEXT)');
  db.run(`INSERT INTO knowledge_searches VALUES ('cli', 'K-20261017-gggg'),
    ('cli', 'K-20261017-gggg'), ('hook', 'K-20261017-eeee'), ('cli', NULL)`);
  const symptoms = JSON.stringify(['error:  раз\nдва', `ключ ${SECRET}`]);
  for (const entry of entries) {
    const { row, status = 'active', opened = 0, fix = 'что' } = entry;
    const { created = CREATED } = entry;
    db.run(
      `INSERT INTO knowledge_entries VALUES (?, ?, ?, ?, ?, ' почему ', ?, ?, ?, ?, ?)`,
      [...row, symptoms, fix, status, opened, opened ? USED : null, created],
    );
  }
  db.close();
  return path;
}
const repo = () => new TrapSqliteRepo(dir().file('traps.db'));

it('только отобранное, с прежним номером; новое названо; повтор ничего не меняет', async () => {
  const path = chronicle([
    { row: ['K-20261017-aaaa', 'trap', null, 'Общая'], opened: 3 },
    { row: ['K-20261017-bbbb', 'trap', 'p', 'Гейт краснеет'] },
    { row: ['K-20261017-cccc', 'trap', 'p', 'Осталась в снимке'], opened: 5 },
    { row: ['K-20261017-dddd', 'fact', null, 'Открывали'], opened: 1 },
    { row: ['K-20261017-ffff', 'trap', null, 'Архив'], status: 'archived' },
    { row: ['K-20261017-jjjj', 'fact', null, 'Впервые открыли'], opened: 1 },
    { row: ['K-20261113-kxcr', 'fact', null, 'Факт разобран'], opened: 1 },
    { row: ['K-20261230-hhhh', 'trap', 'p', 'Свежая'], created: LATER },
    { row: ['K-20261230-iiii', 'trap', null, 'Общая 2'], created: LATER },
    { row: ['K-20261017-gggg', 'fact', null, 'Ответ'], created: LATER },
    { row: ['K-20261017-eeee', 'fact', null, 'Не нужен'], created: LATER },
  ]);
  const picked = [
    'K-20261017-aaaa',
    'K-20261017-bbbb',
    'K-20261017-dddd',
    'K-20261017-ffff',
  ];
  const fresh = [
    'K-20261017-gggg: Ответ',
    'K-20261017-jjjj: Впервые открыли',
    'K-20261230-hhhh, polis: Свежая',
    'K-20261230-iiii: Общая 2',
  ];

  const moved = await moveTraps(path, dir().path, NUR, picked);

  expect(moved).toMatchObject({ moved: 3, skipped: 0, fresh });
  expect(moved.cut).toHaveLength(3);
  const titles = (await repo().findActing()).map(({ no, title }) => [
    no,
    title,
  ]);
  expect(titles.sort()).toEqual([
    ['K-20261017-aaaa', 'Общая'],
    ['K-20261017-bbbb', 'Гейт краснеет'],
    ['K-20261017-dddd', 'Открывали'],
  ]);
  const first = (await repo().findByNo('K-20261017-aaaa'))?.whole;
  expect(first).toMatchObject({
    ...{ cause: 'почему', fix: 'что' },
    recorded: { by: NUR, at: Date.parse(CREATED) },
    opened: { count: 3, at: Date.parse(USED) },
  });
  expect(first?.symptoms[0]).toBe('error: раз два');
  expect(JSON.stringify(first)).not.toContain(SECRET);

  const again = await moveTraps(path, dir().path, NUR, picked);
  const nothing = { moved: 0, cut: [], fresh };
  expect(again).toEqual({ ...nothing, skipped: 3, differs: [] });
  expect(await repo().findActing()).toHaveLength(3);

  const db = new Database(path);
  db.run(
    "UPDATE knowledge_entries SET fix = 'иначе', opened = 9 WHERE id LIKE '%-bbbb'",
  );
  db.run("UPDATE knowledge_entries SET opened = 9 WHERE id LIKE '%-dddd'");
  db.close();
  const differs = ['K-20261017-bbbb'];
  const later = await moveTraps(path, dir().path, NUR, picked);
  expect(later).toEqual({ ...nothing, skipped: 3, differs });

  const added = [...picked, 'K-20261230-iiii'];
  const last = await moveTraps(path, dir().path, NUR, added);
  expect(last).toMatchObject({
    moved: 1,
    skipped: 3,
    fresh: fresh.slice(0, 3),
  });
});

it('в отборе нет повторов', () => {
  expect(new Set(PICKED).size).toBe(PICKED.length);
});

it('команда после слова «токен» цела только в просмотренных записях', async () => {
  const fix = 'Узнай, где токен: `run --twice 2`';
  const path = chronicle([
    { row: ['K-20261113-80be', 'trap', null, 'Просмотрена'], fix },
    { row: ['K-20261113-zzzz', 'trap', null, 'Другая'], fix },
  ]);

  await moveTraps(path, dir().path, NUR, [
    'K-20261113-80be',
    'K-20261113-zzzz',
  ]);

  const fixOf = async (no: string) => (await repo().findByNo(no))?.whole.fix;
  expect(await fixOf('K-20261113-80be')).toBe(
    'Узнай, где токен. `run --twice 2`',
  );
  expect(await fixOf('K-20261113-zzzz')).toBe(
    'Узнай, где токен: [вырезано: пароль]',
  );
});

it('правило в permissions добавляет человек, а не агент', async () => {
  const ask =
    'добавляет только человек: агент просит его об этом, сам настройки не правит и отказ не обходит.';
  const path = chronicle([
    {
      row: ['K-20261017-kqg7', 'trap', null, 'Запись наружу'],
      fix: 'Либо добавить в permissions.allow (a.json) правило вида "Bash(x:*)", либо выйти из auto mode (Shift+Tab) и подтверждать каждый вызов. Дальше.',
    },
    {
      row: ['K-20261116-gf3a', 'trap', null, 'Деструктивное'],
      fix: 'Для нужной команды, добавить явное правило в permissions.allow файла a.json, по образцу "Bash(x:*)" — после этого команда проходит.',
    },
  ]);

  await moveTraps(path, dir().path, NUR, [
    'K-20261017-kqg7',
    'K-20261116-gf3a',
  ]);

  const fixOf = async (no: string) => (await repo().findByNo(no))?.whole.fix;
  expect(await fixOf('K-20261017-kqg7')).toBe(
    `Правило в permissions.allow (a.json) вида "Bash(x:*)" ${ask} Либо человек выходит из auto mode (Shift+Tab) и подтверждает каждый вызов. Дальше.`,
  );
  expect(await fixOf('K-20261116-gf3a')).toBe(
    `Для нужной команды, правило в permissions.allow файла a.json, по образцу "Bash(x:*)", ${ask} После этого команда проходит.`,
  );
});

it('совет обойти проверку заменён: сказать человеку', async () => {
  const said: [no: string, was: string, now: string][] = [
    [
      'K-20261104-439g',
      'Разбивать. Для гейта/последовательности шагов положить её в скрипт (например, `scripts/gate.sh`) и вызвать одной командой — тогда проверка проходит по имени скрипта.',
      'Разбивать. Проверка отказала — скажи человеку.',
    ],
    [
      'K-20261116-84ql',
      'нажимать клавишу по состоянию экрана — выбрать Down или Enter, повторять реже. Проверить, нет ли диалога: перевести выбор на «Yes» через Down и подтвердить Enter (или заранее добавить папку в доверенные), и только после этого посылать нажатия.',
      'нажимать клавишу по состоянию экрана, повторять реже. Проверить, нет ли диалога: доверие папке подтверждает только человек, скажи ему, и только после этого посылать нажатия.',
    ],
    [
      'K-20261210-fw9p',
      "сводить к коротким строкам без '=' и ';', например: x. Если срез всё равно блокируется — уменьшить окно или убрать из шаблона подозрительные символы (ключ=значение, ;, ?).",
      'сводить к коротким строкам, например: x. Проверка отказала — скажи человеку.',
    ],
    [
      'K-20261222-h6zp',
      'Дождаться. Чтобы запускать тяжёлый прогон с другим путём замка, задать переменную HEAVY_RUN_LOCK (см. запись).',
      'Дождаться. Замок общий, другого пути нет: держат слишком долго — скажи человеку.',
    ],
  ];
  const path = chronicle(
    said.map(([no, fix]) => ({ row: [no, 'trap', null, no], fix })),
  );

  await moveTraps(
    path,
    dir().path,
    NUR,
    said.map(([no]) => no),
  );

  for (const [no, , now] of said) {
    expect((await repo().findByNo(no))?.whole.fix).toBe(now);
  }
});

it('правка не нашла своих слов — запись названа и не перенесена', async () => {
  const path = chronicle([
    { row: ['K-20261017-kqg7', 'trap', null, 'Другие слова'], fix: 'иначе' },
    {
      row: ['K-20261210-fw9p', 'trap', null, 'Нашлась одна из двух'],
      fix: "строкам без '=' и ';', а дальше иначе",
    },
  ]);

  const moved = await moveTraps(path, dir().path, NUR, [
    'K-20261017-kqg7',
    'K-20261210-fw9p',
  ]);

  const fresh = [
    'K-20261017-kqg7: Другие слова',
    'K-20261210-fw9p: Нашлась одна из двух',
  ];
  expect(moved).toMatchObject({ moved: 0, fresh });
  expect(await repo().findActing()).toEqual([]);
});
