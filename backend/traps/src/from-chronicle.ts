/**
 * Разовый перенос ловушек из chronicle; после дела файл удаляется.
 *
 *   bun backend/traps/src/from-chronicle.ts <копия chronicle.db> <каталог данных> <uuid человека> [номер…]
 *
 * Берёт только отобранное (287) и номера, названные в команде. Записанное в
 * chronicle после разбора называет в `fresh` и не переносит: решает агент.
 * Номера прежние. Только добавляет: записанный номер пропускает, поэтому повтор
 * безвреден — и служит сверкой: `skipped` — сколько уже здесь, `differs` — чьи
 * слова разошлись. Мимо операций: они дали бы новый номер и отказали похожим.
 */
import { Database } from 'bun:sqlite';
import { join } from 'node:path';
import { cleanTrap, TrapAr } from '@polis/domain/traps';
import { PICKED, REVIEWED_AT } from './from-chronicle.picked';
import { TrapSqliteRepo } from './infra/trap.sqlite-repo';

type Row = {
  id: string;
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

/** Факты — только пригодившиеся (286). */
const SELECT = `
  SELECT e.id, p.name AS project, e.title, e.symptoms, e.cause, e.fix,
    e.opened, e.last_used_at, e.created_at
  FROM knowledge_entries e LEFT JOIN projects p ON p.id = e.project_id
  WHERE e.status = 'active' AND (e.kind = 'trap' OR e.opened > 0 OR e.id IN
    (SELECT top_id FROM knowledge_searches WHERE source = 'cli'))
  ORDER BY e.id
`;

type Moved = {
  moved: number;
  /** Были записаны раньше. */
  skipped: number;
  /** Из них — номера, чьи слова здесь и в chronicle разные: сверка. */
  differs: string[];
  /** Номер и что в нём вырезано. */
  cut: string[];
  /** Появились после разбора и не перенесены: номер, проект, заголовок. */
  fresh: string[];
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

const named = ({ id, project, title }: Row) =>
  `${id}${project ? `, ${project}` : ''}: ${oneLine(title)}`;

export async function moveTraps(
  chronicle: string,
  dataDir: string,
  by: string,
  picked: readonly string[] = PICKED,
): Promise<Moved> {
  const db = new Database(chronicle, { readonly: true });
  const rows = db.query<Row, []>(SELECT).all();
  db.close();
  const repo = new TrapSqliteRepo(join(dataDir, 'traps.db'));
  const moved: Moved = {
    moved: 0,
    skipped: 0,
    differs: [],
    cut: [],
    fresh: [],
  };
  for (const row of rows) {
    const at = Date.parse(row.created_at);
    if (!picked.includes(row.id)) {
      if (at > REVIEWED_AT) moved.fresh.push(named(row));
      continue;
    }
    const { words, cut } = cleanTrap({
      title: oneLine(row.title),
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
    const used = row.last_used_at ? Date.parse(row.last_used_at) : undefined;
    const trap = TrapAr.restore({
      // Скобки — мимо `protected`: `create` дал бы свой номер, а без метки
      // «новая» хранилище искало бы прежнюю запись.
      ...TrapAr['newState'](crypto.randomUUID(), at),
      ...{ no: row.id, ...words, recorded: { by, at } },
      opened: { count: row.opened, at: row.opened > 0 ? used : undefined },
    });
    await repo.save(trap);
    moved.moved++;
    if (cut.length > 0) {
      const items = cut.map(({ what, count }) => `${what} ${count}`);
      moved.cut.push(`${row.id}: ${items.join(', ')}`);
    }
  }
  return moved;
}

if (import.meta.main) {
  const [chronicle, dataDir, by, ...added] = process.argv.slice(2);
  if (!chronicle || !dataDir || !by) {
    console.error('нужны: копия chronicle.db, каталог данных, uuid человека');
    process.exit(1);
  }
  const picked = [...PICKED, ...added];
  const moved = await moveTraps(chronicle, dataDir, by, picked);
  console.log(JSON.stringify(moved, null, 2));
}
