import type { Database } from 'bun:sqlite';
import { type SqliteColumns, SqliteRepo } from '@polis/be-app';
import { WeekSummaryAr, WeekSummaryArDef } from '@polis/domain/reports';
import type { WeekSummaryRepo } from '../week-summary/week-summary.repo';

/**
 * Пустой `goal` — неделя самого полиса; `day` — последний её день. Тихие — в
 * таблице рядом, а не столбцом: прежней базе новый столбец не добавить без
 * переноса.
 */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS weekSummary (
    uuid TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    polis TEXT NOT NULL,
    goal TEXT,
    day TEXT NOT NULL,
    state BLOB NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS weekSummary_polis ON weekSummary (polis, day);
  CREATE INDEX IF NOT EXISTS weekSummary_goal ON weekSummary (goal, day);
  CREATE TABLE IF NOT EXISTS quietWeek (uuid TEXT PRIMARY KEY) STRICT;
`;

const AMONG = 'IN (SELECT value FROM json_each(?))';
const DAYS = 'day BETWEEN ? AND ? ORDER BY day, uuid';
const MOVED = 'uuid NOT IN (SELECT uuid FROM quietWeek)';

/** Собранные недели — `reports.db`, рядом с итогами дня. */
export class WeekSummarySqliteRepo
  extends SqliteRepo<typeof WeekSummaryArDef, WeekSummaryAr>
  implements WeekSummaryRepo
{
  constructor(filePath: string) {
    super(WeekSummaryArDef, filePath, SCHEMA, WeekSummaryAr.restore);
  }

  async findByIds(uuids: readonly string[]): Promise<WeekSummaryAr[]> {
    return this.found(`WHERE uuid ${AMONG}`, JSON.stringify(uuids));
  }

  async findByPolises(
    polisIds: readonly string[],
    from: string,
    to: string,
  ): Promise<WeekSummaryAr[]> {
    const ids = JSON.stringify(polisIds);
    return this.found(`WHERE polis ${AMONG} AND ${DAYS}`, ids, from, to);
  }

  async findByGoals(
    goalIds: readonly string[],
    from: string,
    to: string,
  ): Promise<WeekSummaryAr[]> {
    const ids = JSON.stringify(goalIds);
    return this.found(`WHERE goal ${AMONG} AND ${DAYS}`, ids, from, to);
  }

  async findLatest(
    polisIds: readonly string[],
    goalIds: readonly string[],
    before: string,
  ): Promise<WeekSummaryAr[]> {
    // Рядом с MAX в SQLite прочие столбцы — из той же, последней строки.
    return this.found(
      `WHERE uuid IN (
        SELECT uuid FROM (
          SELECT uuid, MAX(day) FROM weekSummary
          WHERE goal ${AMONG} AND day < ? AND ${MOVED}
          GROUP BY goal
          UNION ALL
          SELECT uuid, MAX(day) FROM weekSummary
          WHERE goal IS NULL AND polis ${AMONG} AND day < ? AND ${MOVED}
          GROUP BY polis
        )
      )`,
      ...[JSON.stringify(goalIds), before, JSON.stringify(polisIds), before],
    );
  }

  protected columns({ place, to }: WeekSummaryAr): SqliteColumns {
    const { polisId, goalId } = place;
    return { polis: polisId, goal: goalId ?? null, day: to };
  }

  protected override writeBeside(db: Database, week: WeekSummaryAr): void {
    if (!week.isQuiet) return;
    db.query('INSERT INTO quietWeek (uuid) VALUES (?)').run(week.uuid);
  }
}
