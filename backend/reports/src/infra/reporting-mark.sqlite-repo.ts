import { type SqliteColumns, SqliteRepo } from '@polis/be-app';
import { ReportingMarkAr, ReportingMarkArDef } from '@polis/domain/reports';
import type { ReportingMarkRepo } from '../reporting-mark/reporting-mark.repo';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS reportingMark (
    uuid TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    state BLOB NOT NULL
  ) STRICT;
`;

/** Метки целей и полисов — `reports.db`, рядом с отчётами. */
export class ReportingMarkSqliteRepo
  extends SqliteRepo<typeof ReportingMarkArDef, ReportingMarkAr>
  implements ReportingMarkRepo
{
  constructor(filePath: string) {
    super(ReportingMarkArDef, filePath, SCHEMA, ReportingMarkAr.restore);
  }

  async findAll(): Promise<ReportingMarkAr[]> {
    return this.found('');
  }

  /** Ищут только по id. */
  protected columns(): SqliteColumns {
    return {};
  }
}
