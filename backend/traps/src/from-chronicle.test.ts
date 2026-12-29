import { Database } from 'bun:sqlite';
import { expect, it } from 'bun:test';
import { testUuid, useTempDir } from 'dmg-core/testing';
import { moveTraps } from './from-chronicle';
import { TrapSqliteRepo } from './infra/trap.sqlite-repo';

const dir = useTempDir('from-chronicle-');
const NUR = testUuid('nur');
const CREATED = '2026-10-17T10:00:00.000Z';
const USED = '2026-12-01T10:00:00.000Z';
/** Выдуман. */
const SECRET = `ghp_${'x1'.repeat(18)}`;

type Entry = [id: string, kind: string, project: string | null, title: string];

/** База chronicle: только нужные таблицы и поля. */
function chronicle(
  entries: { row: Entry; status?: string; opened?: number; fix?: string }[],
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
  for (const { row, status = 'active', opened = 0, fix = 'что' } of entries) {
    db.run(
      `INSERT INTO knowledge_entries VALUES (?, ?, ?, ?, ?, ' почему ', ?, ?, ?, ?, ?)`,
      [...row, symptoms, fix, status, opened, opened ? USED : null, CREATED],
    );
  }
  db.close();
  return path;
}
const repo = () => new TrapSqliteRepo(dir().file('traps.db'));

it('действующие ловушки и факты, которые пригодились, — с прежним номером; повтор ничего не меняет', async () => {
  const path = chronicle([
    { row: ['K-20261017-aaaa', 'trap', null, 'Общая'], opened: 3 },
    { row: ['K-20261017-bbbb', 'trap', 'p', 'Гейт краснеет'] },
    { row: ['K-20261017-cccc', 'trap', 'p', 'Polis не встаёт'] },
    { row: ['K-20261017-dddd', 'fact', null, 'Открывали'], opened: 1 },
    { row: ['K-20261017-eeee', 'fact', null, 'Не открывали'] },
    { row: ['K-20261017-ffff', 'trap', null, 'Архив'], status: 'archived' },
    { row: ['K-20261017-gggg', 'fact', null, 'Лучший ответ агенту'] },
  ]);

  const moved = await moveTraps(path, dir().path, NUR);

  expect(moved).toMatchObject({
    traps: 3,
    facts: ['K-20261017-dddd', 'K-20261017-gggg'],
    skipped: 0,
  });
  expect(moved.cut).toHaveLength(5);
  const titles = (await repo().findActing()).map(({ no, title }) => [
    no,
    title,
  ]);
  expect(titles.sort()).toEqual([
    ['K-20261017-aaaa', 'Общая'],
    ['K-20261017-bbbb', 'polis: Гейт краснеет'],
    ['K-20261017-cccc', 'Polis не встаёт'],
    ['K-20261017-dddd', 'Открывали'],
    ['K-20261017-gggg', 'Лучший ответ агенту'],
  ]);
  const first = (await repo().findByNo('K-20261017-aaaa'))?.whole;
  expect(first).toMatchObject({
    ...{ cause: 'почему', fix: 'что' },
    recorded: { by: NUR, at: Date.parse(CREATED) },
    opened: { count: 3, at: Date.parse(USED) },
  });
  expect(first?.symptoms[0]).toBe('error: раз два');
  expect(JSON.stringify(first)).not.toContain(SECRET);

  const again = await moveTraps(path, dir().path, NUR);
  const nothing = { traps: 0, facts: [], cut: [] };
  expect(again).toEqual({ ...nothing, skipped: 5, differs: [] });
  expect(await repo().findActing()).toHaveLength(5);

  const db = new Database(path);
  db.run(
    "UPDATE knowledge_entries SET fix = 'иначе', opened = 9 WHERE id LIKE '%-bbbb'",
  );
  db.run("UPDATE knowledge_entries SET opened = 9 WHERE id LIKE '%-cccc'");
  db.close();
  const differs = ['K-20261017-bbbb'];
  const later = await moveTraps(path, dir().path, NUR);
  expect(later).toEqual({ ...nothing, skipped: 5, differs });
});

it('команда после слова «токен» цела только в просмотренных записях', async () => {
  const fix = 'Узнай, где токен: `run --twice 2`';
  const path = chronicle([
    { row: ['K-20261113-80be', 'trap', null, 'Просмотрена'], fix },
    { row: ['K-20261113-zzzz', 'trap', null, 'Другая'], fix },
  ]);

  await moveTraps(path, dir().path, NUR);

  const fixOf = async (no: string) => (await repo().findByNo(no))?.whole.fix;
  expect(await fixOf('K-20261113-80be')).toBe(
    'Узнай, где токен. `run --twice 2`',
  );
  expect(await fixOf('K-20261113-zzzz')).toBe(
    'Узнай, где токен: [вырезано: пароль]',
  );
});

it('команда с чтением токена цела только в просмотренной записи', async () => {
  const fix =
    'TOKEN=$(jq -r .a x.json)\ncurl -H "Authorization: Bearer $TOKEN" x';
  const path = chronicle([
    {
      row: ['R-pi-antigravity-verify-account-403', 'trap', null, 'Просмотрена'],
      fix,
    },
    { row: ['K-20261113-zzzz', 'trap', null, 'Другая'], fix },
  ]);

  await moveTraps(path, dir().path, NUR);

  const fixOf = async (no: string) => (await repo().findByNo(no))?.whole.fix;
  expect(await fixOf('R-pi-antigravity-verify-account-403')).toBe(
    'AUTH=$(jq -r .a x.json)\ncurl -H "Authorization: Bearer $AUTH" x',
  );
  expect(await fixOf('K-20261113-zzzz')).toBe(
    'TOKEN=[вырезано: пароль]\ncurl -H "Authorization: Bearer $TOKEN" x',
  );
});
