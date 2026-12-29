/**
 * Разовый перенос ловушек из chronicle; после дела файл удаляется.
 *
 *   bun backend/traps/src/from-chronicle.ts <копия chronicle.db> <каталог данных> <uuid человека>
 *
 * Берёт действующие ловушки и факты, которые пригодились: их открывали (286) или
 * они были лучшим ответом на поиск агента. Номера прежние. Только добавляет:
 * записанный номер пропускает, поэтому повтор безвреден — и служит сверкой:
 * `skipped` — сколько уже здесь, `differs` — чьи слова разошлись. Мимо операций:
 * они дали бы новый номер и отказали похожим.
 */
import { Database } from 'bun:sqlite';
import { join } from 'node:path';
import { cleanTrap, TrapAr } from '@polis/domain/traps';
import { TrapSqliteRepo } from './infra/trap.sqlite-repo';

type Row = {
  id: string;
  kind: 'trap' | 'fact';
  project: string | null;
  title: string;
  /** JSON-массив. */
  symptoms: string;
  cause: string;
  fix: string;
  opened: number;
  last_used_at: string | null;
  created_at: string;
};

const SELECT = `
  SELECT e.id, e.kind, p.name AS project, e.title, e.symptoms, e.cause, e.fix,
    e.opened, e.last_used_at, e.created_at
  FROM knowledge_entries e LEFT JOIN projects p ON p.id = e.project_id
  WHERE e.status = 'active' AND (e.kind = 'trap' OR e.opened > 0 OR e.id IN
    (SELECT top_id FROM knowledge_searches WHERE source = 'cli'))
  ORDER BY e.id
`;

type Moved = {
  traps: number;
  /** Номера. */
  facts: string[];
  /** Были записаны раньше. */
  skipped: number;
  /** Из них — номера, чьи слова здесь и в chronicle разные: сверка. */
  differs: string[];
  /** Номер и что в нём вырезано. */
  cut: string[];
};

/** «токен…: `команда`» — двоеточие на точку. */
const dotted = (fix: string) => fix.replace(/(токен[^\n:`]*):(?= `)/i, '$1.');
/**
 * В этих решениях очистка приняла бы за пароль команду. Просмотрены глазами,
 * секрета нет. Только по номерам: в другой записи так может стоять и настоящий.
 */
const REWORDED: Readonly<Record<string, (fix: string) => string>> = {
  'K-20261113-80be': dotted,
  'K-20261207-n8dx': dotted,
  // Переменная `TOKEN=$(…)` зовётся иначе.
  'R-pi-antigravity-verify-account-403': (fix) =>
    fix.replace(/\bTOKEN\b/g, 'AUTH'),
};
const reworded = ({ id, fix }: Row) => REWORDED[id]?.(fix) ?? fix;

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Чужой проект виден из заголовка: отметки «проект» у ловушки нет. */
const titled = (title: string, project: string | null) =>
  !project || title.toLowerCase().includes(project.toLowerCase())
    ? title
    : `${project}: ${title}`;

export async function moveTraps(
  chronicle: string,
  dataDir: string,
  by: string,
): Promise<Moved> {
  const db = new Database(chronicle, { readonly: true });
  const rows = db.query<Row, []>(SELECT).all();
  db.close();
  const repo = new TrapSqliteRepo(join(dataDir, 'traps.db'));
  const moved: Moved = {
    traps: 0,
    facts: [],
    skipped: 0,
    differs: [],
    cut: [],
  };
  for (const row of rows) {
    const { words, cut } = cleanTrap({
      title: oneLine(titled(row.title, row.project)),
      symptoms: (JSON.parse(row.symptoms) as string[]).map(oneLine),
      cause: row.cause.trim(),
      fix: reworded(row).trim(),
    });
    const already = await repo.findByNo(row.id);
    if (already) {
      moved.skipped++;
      const { title, symptoms, cause, fix } = already.whole;
      const same = Bun.deepEquals({ title, symptoms, cause, fix }, words);
      if (!same) moved.differs.push(row.id);
      continue;
    }
    const at = Date.parse(row.created_at);
    const used = row.last_used_at ? Date.parse(row.last_used_at) : undefined;
    const trap = TrapAr.restore({
      // Скобки — мимо `protected`: `create` дал бы свой номер, а без метки
      // «новая» хранилище искало бы прежнюю запись.
      ...TrapAr['newState'](crypto.randomUUID(), at),
      ...{ no: row.id, ...words, recorded: { by, at } },
      opened: { count: row.opened, at: row.opened > 0 ? used : undefined },
    });
    await repo.save(trap);
    if (row.kind === 'trap') moved.traps++;
    else moved.facts.push(row.id);
    if (cut.length > 0) {
      const items = cut.map(({ what, count }) => `${what} ${count}`);
      moved.cut.push(`${row.id}: ${items.join(', ')}`);
    }
  }
  return moved;
}

if (import.meta.main) {
  const [chronicle, dataDir, by] = process.argv.slice(2);
  if (!chronicle || !dataDir || !by) {
    console.error('нужны: копия chronicle.db, каталог данных, uuid человека');
    process.exit(1);
  }
  console.log(JSON.stringify(await moveTraps(chronicle, dataDir, by), null, 2));
}
