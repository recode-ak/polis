import { type SqliteColumns, SqliteRepo } from '@polis/be-app';
import { WeekSummaryAr, WeekSummaryArDef } from '@polis/domain/reports';
import type { WeekSummaryRepo } from '../week-summary/week-summary.repo';

/** Пустой `goal` — неделя самого полиса; `day` — последний её день. */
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
`;

const AMONG = 'IN (SELECT value FROM json_each(?))';
const DAYS = 'day BETWEEN ? AND ? ORDER BY day, uuid';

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

  protected columns({ place, to }: WeekSummaryAr): SqliteColumns {
    const { polisId, goalId } = place;
    return { polis: polisId, goal: goalId ?? null, day: to };
  }
}
