import { type SqliteColumns, SqliteRepo } from '@polis/be-app';
import { ReportAr, ReportArDef } from '@polis/domain/reports';
import type { ReportRepo } from '../report/report.repo';

/** Пустые `goal` и `person` — отчёт к самому полису и общий. */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS report (
    uuid TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    polis TEXT NOT NULL,
    goal TEXT,
    person TEXT,
    day TEXT NOT NULL,
    at INTEGER NOT NULL,
    state BLOB NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS report_polis ON report (polis, day);
  CREATE INDEX IF NOT EXISTS report_goal ON report (goal, day);
  CREATE INDEX IF NOT EXISTS report_person ON report (person, day);
`;

const DAYS = 'day BETWEEN ? AND ? ORDER BY day, at';

/** Отчёты — `reports.db`. */
export class ReportSqliteRepo
  extends SqliteRepo<typeof ReportArDef, ReportAr>
  implements ReportRepo
{
  constructor(filePath: string) {
    super(ReportArDef, filePath, SCHEMA, ReportAr.restore);
  }

  async findByIds(uuids: readonly string[]): Promise<ReportAr[]> {
    const among = 'uuid IN (SELECT value FROM json_each(?))';
    return this.found(`WHERE ${among}`, JSON.stringify(uuids));
  }

  async findByPolis(
    polisId: string,
    from: string,
    to: string,
  ): Promise<ReportAr[]> {
    return this.found(`WHERE polis = ? AND ${DAYS}`, polisId, from, to);
  }

  async findByPolises(
    polisIds: readonly string[],
    from: string,
    to: string,
  ): Promise<ReportAr[]> {
    const among = 'polis IN (SELECT value FROM json_each(?))';
    const ids = JSON.stringify(polisIds);
    return this.found(`WHERE ${among} AND ${DAYS}`, ids, from, to);
  }

  async findByGoal(
    goalId: string,
    from: string,
    to: string,
  ): Promise<ReportAr[]> {
    return this.found(`WHERE goal = ? AND ${DAYS}`, goalId, from, to);
  }

  async findByGoals(
    goalIds: readonly string[],
    from: string,
    to: string,
  ): Promise<ReportAr[]> {
    const among = 'goal IN (SELECT value FROM json_each(?))';
    const ids = JSON.stringify(goalIds);
    return this.found(`WHERE ${among} AND ${DAYS}`, ids, from, to);
  }

  async findByPerson(
    personId: string,
    from: string,
    to: string,
  ): Promise<ReportAr[]> {
    return this.found(`WHERE person = ? AND ${DAYS}`, personId, from, to);
  }

  protected columns(ar: ReportAr): SqliteColumns {
    const { polisId, goalId, personId, day, at } = ar;
    return {
      ...{ polis: polisId, goal: goalId ?? null },
      ...{ person: personId ?? null, day, at },
    };
  }
}
