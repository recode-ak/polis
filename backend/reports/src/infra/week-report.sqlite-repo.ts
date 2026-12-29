import { type SqliteColumns, SqliteRepo } from '@polis/be-app';
import { WeekReportAr, WeekReportArDef } from '@polis/domain/reports';
import type { WeekReportRepo } from '../week-report/week-report.repo';

/** Пустой `goal` — неделя самого полиса; `day` — последний её день. */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS weekReport (
    uuid TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    polis TEXT NOT NULL,
    goal TEXT,
    day TEXT NOT NULL,
    at INTEGER NOT NULL,
    state BLOB NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS weekReport_polis ON weekReport (polis, day);
  CREATE INDEX IF NOT EXISTS weekReport_goal ON weekReport (goal, day);
`;

const AMONG = 'IN (SELECT value FROM json_each(?))';
const DAYS = 'day BETWEEN ? AND ? ORDER BY day, at';

/** Присланные недели — `reports.db`, рядом с отчётами о дне. */
export class WeekReportSqliteRepo
  extends SqliteRepo<typeof WeekReportArDef, WeekReportAr>
  implements WeekReportRepo
{
  constructor(filePath: string) {
    super(WeekReportArDef, filePath, SCHEMA, WeekReportAr.restore);
  }

  async findByPolises(
    polisIds: readonly string[],
    from: string,
    to: string,
  ): Promise<WeekReportAr[]> {
    const ids = JSON.stringify(polisIds);
    return this.found(`WHERE polis ${AMONG} AND ${DAYS}`, ids, from, to);
  }

  async findByGoals(
    goalIds: readonly string[],
    from: string,
    to: string,
  ): Promise<WeekReportAr[]> {
    const ids = JSON.stringify(goalIds);
    return this.found(`WHERE goal ${AMONG} AND ${DAYS}`, ids, from, to);
  }

  protected columns({ polisId, goalId, to, at }: WeekReportAr): SqliteColumns {
    return { polis: polisId, goal: goalId ?? null, day: to, at };
  }
}
