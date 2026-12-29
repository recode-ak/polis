import { type SqliteColumns, SqliteRepo } from '@polis/be-app';
import { DaySummaryAr, DaySummaryArDef } from '@polis/domain/reports';
import type { DaySummaryRepo } from '../day-summary/day-summary.repo';

/** `goal` пуст — итог самого полиса; `upTo` — конец промежутка. */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS daySummary (
    uuid TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    polis TEXT NOT NULL,
    goal TEXT,
    day TEXT NOT NULL,
    upTo INTEGER NOT NULL,
    state BLOB NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS daySummary_polis ON daySummary (polis, day);
  CREATE INDEX IF NOT EXISTS daySummary_goal ON daySummary (goal, day);
`;

const DAYS = 'day BETWEEN ? AND ?';

/** Итоги дня — `reports.db`, рядом с отчётами. */
export class DaySummarySqliteRepo
  extends SqliteRepo<typeof DaySummaryArDef, DaySummaryAr>
  implements DaySummaryRepo
{
  constructor(filePath: string) {
    super(DaySummaryArDef, filePath, SCHEMA, DaySummaryAr.restore);
  }

  async findByIds(uuids: readonly string[]): Promise<DaySummaryAr[]> {
    const among = 'uuid IN (SELECT value FROM json_each(?))';
    return this.found(`WHERE ${among}`, JSON.stringify(uuids));
  }

  async findByPolis(
    polisId: string,
    from: string,
    to: string,
  ): Promise<DaySummaryAr[]> {
    return this.found(`WHERE polis = ? AND ${DAYS}`, polisId, from, to);
  }

  async findByGoal(
    goalId: string,
    from: string,
    to: string,
  ): Promise<DaySummaryAr[]> {
    return this.found(`WHERE goal = ? AND ${DAYS}`, goalId, from, to);
  }

  async findLastOfPolis(polisId: string): Promise<DaySummaryAr | undefined> {
    const last = 'goal IS NULL ORDER BY upTo DESC LIMIT 1';
    return this.found(`WHERE polis = ? AND ${last}`, polisId)[0];
  }

  protected columns({ place, day, to }: DaySummaryAr): SqliteColumns {
    const { polisId, goalId } = place;
    return { polis: polisId, goal: goalId ?? null, day, upTo: to };
  }
}
