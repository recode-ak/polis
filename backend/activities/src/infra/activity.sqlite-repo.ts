import type { Database } from 'bun:sqlite';
import { ActivityAr, ActivityArDef } from '@polis/domain/activities';
import { pageRange } from '@polis/kernel';
import { SqliteRepository, type SqliteStore } from 'dmg-core/app/sqlite';
import type {
  ActivityFilter,
  ActivityRepo,
  CountedLine,
  CountFilter,
} from '../activity/activity.repo';

/**
 * `person` — кого звали и кто пришёл сам: роль, где он сейчас и когда
 * позвали, впервые взял и впервые сделал; `NULL` — такого не было. Отборы и
 * счёт идут по этим строкам, а отметки целиком лежат в `state`. Указатели — по
 * замеру: порядок страниц и всё о человеке — где его ждут и счёт, который из
 * самой таблицы не читает ничего.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS activity (
  uuid TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  about_kind TEXT NOT NULL,
  about TEXT NOT NULL,
  polis TEXT NOT NULL,
  app TEXT NOT NULL,
  kind TEXT NOT NULL,
  opened_by TEXT,
  opened INTEGER NOT NULL,
  closed INTEGER,
  outcome TEXT,
  state TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS person (
  activity TEXT NOT NULL,
  person TEXT NOT NULL,
  role TEXT NOT NULL,
  label TEXT NOT NULL,
  state TEXT NOT NULL,
  invited INTEGER,
  taken INTEGER,
  done INTEGER,
  PRIMARY KEY (activity, person)
);
CREATE INDEX IF NOT EXISTS activity_opened ON activity (opened);
CREATE INDEX IF NOT EXISTS person_line ON person (person, state, activity, role, label, invited, taken, done);
`;

type Param = string | number;

/** Условие «один из этих»: список едет одним значением. */
const oneOf = (column: string) =>
  `${column} IN (SELECT value FROM json_each(?))`;

/** Условие отбора: только из названного, поэтому годятся и указатели. */
function conditionsOf(
  filter: ActivityFilter & Pick<CountFilter, 'openedAfter'>,
) {
  const parts: string[] = [];
  const params: Param[] = [];
  const add = (sql: string, ...values: Param[]) => {
    parts.push(sql);
    params.push(...values);
  };
  const { app, openedBy, open, closedAfter, personIds, states } = filter;
  const { openedAfter } = filter;
  for (const [column, values] of [
    ['uuid', filter.activityIds],
    ['polis', filter.polisIds],
    ['about', filter.aboutIds],
    ['kind', filter.kinds],
  ] as const) {
    if (values) add(oneOf(column), JSON.stringify(values));
  }
  if (app !== undefined) add('app = ?', app);
  if (openedBy !== undefined) add('opened_by = ?', openedBy);
  if (open !== undefined) add(`closed IS ${open ? '' : 'NOT '}NULL`);
  if (closedAfter !== undefined) add('closed > ?', closedAfter);
  if (openedAfter !== undefined) add('opened > ?', openedAfter);
  // Одним условием: человек и его состояние — из одной строки.
  const whose = [
    ...(personIds ? [['person', personIds] as const] : []),
    ...(states ? [['state', states] as const] : []),
  ];
  if (whose.length > 0) {
    add(
      `uuid IN (SELECT activity FROM person WHERE ${whose.map(([column]) => oneOf(column)).join(' AND ')})`,
      ...whose.map(([, values]) => JSON.stringify(values)),
    );
  }
  return { parts, params };
}

const whereOf = (parts: readonly string[]) =>
  parts.length > 0 ? `WHERE ${parts.join(' AND ')}` : '';

type CountRow = Omit<CountedLine, 'as'> & {
  readonly code: string;
  readonly label: string;
};

export class ActivitySqliteRepo
  extends SqliteRepository<typeof ActivityArDef, ActivityAr>
  implements ActivityRepo
{
  constructor(store: SqliteStore) {
    super(ActivityArDef, store, SCHEMA, (state) => ActivityAr.restore(state));
  }

  async findListed(filter: Parameters<ActivityRepo['findListed']>[0]) {
    const { parts, params } = conditionsOf(filter);
    const where = whereOf(parts);
    const { offset, limit } = pageRange(filter);
    // Счёт — раньше: подойдёт ещё одно — страница на нём не оборвётся.
    const [counted] = await this.rows<{ n: number }>(
      `SELECT count(*) AS n FROM activity ${where}`,
      ...params,
    );
    const found = await this.found(
      `${where} ORDER BY opened DESC, rowid DESC LIMIT ? OFFSET ?`,
      ...[...params, limit, offset],
    );
    return { found, total: counted?.n ?? 0 };
  }

  async count({ personIds, ...filter }: CountFilter) {
    const { parts, params } = conditionsOf(filter);
    // `label` берётся из строки с наибольшим `latest`: так SQLite обещает,
    // когда max в запросе один.
    const rows = await this.rows<CountRow & { latest: number }>(
      `SELECT p.person AS personId, kind, p.role AS code, p.label,
         max(a.rowid) AS latest,
         count(p.invited) AS invited,
         count(*) FILTER (WHERE p.invited IS NOT NULL AND coalesce(p.taken, p.done) IS NOT NULL) AS taken,
         count(*) FILTER (WHERE p.invited IS NOT NULL AND p.done IS NOT NULL) AS done,
         count(*) FILTER (WHERE p.invited IS NULL) AS uninvited
       FROM person AS p JOIN activity AS a ON a.uuid = p.activity
       ${whereOf([
         oneOf('p.person'),
         "p.state <> 'absent'",
         // Незваный, что взял и не сделал, не считается нигде.
         '(p.invited IS NOT NULL OR p.done IS NOT NULL)',
         "a.outcome IS NOT 'cancelled'",
         ...parts,
       ])}
       GROUP BY p.person, kind, p.role ORDER BY p.person, kind, p.role`,
      ...[JSON.stringify(personIds), ...params],
    );
    return rows.map(({ code, label, latest: _, ...line }) => ({
      ...{ ...line, as: { code, label } },
    }));
  }

  protected columns(activity: ActivityAr) {
    const { about, polisId: polis, app, kind, closed } = activity;
    return {
      ...{ about_kind: about.kind, about: about.id, polis, app, kind },
      ...{ opened_by: activity.openedBy ?? null, opened: activity.openedAt },
      ...{ closed: closed?.at ?? null, outcome: closed?.outcome ?? null },
    };
  }

  protected override writeBeside(db: Database, activity: ActivityAr): void {
    const { uuid, people } = activity;
    db.query('DELETE FROM person WHERE activity = ?').run(uuid);
    const insert = db.query(
      'INSERT INTO person (activity, person, role, label, state, invited, taken, done) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const { personId, as, state, invitedAt, marks } of people) {
      const first = (said: 'taken' | 'done') =>
        marks.find((each) => each.state === said)?.at ?? null;
      insert.run(
        ...[uuid, personId, as.code, as.label, state],
        ...[invitedAt ?? null, first('taken'), first('done')],
      );
    }
  }
}
