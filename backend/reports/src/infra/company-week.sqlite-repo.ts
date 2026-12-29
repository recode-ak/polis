import { type SqliteColumns, SqliteRepo } from '@polis/be-app';
import { CompanyWeekAr, CompanyWeekArDef } from '@polis/domain/reports';
import type { CompanyWeekRepo } from '../company-week/company-week.repo';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS companyWeek (
    uuid TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    state BLOB NOT NULL
  ) STRICT;
`;

/** Расписание и ход недель у компаний — `reports.db`, рядом с отчётами. */
export class CompanyWeekSqliteRepo
  extends SqliteRepo<typeof CompanyWeekArDef, CompanyWeekAr>
  implements CompanyWeekRepo
{
  constructor(filePath: string) {
    super(CompanyWeekArDef, filePath, SCHEMA, CompanyWeekAr.restore);
  }

  /** Ищут только по id. */
  protected columns(): SqliteColumns {
    return {};
  }
}
