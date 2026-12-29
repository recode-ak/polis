import { type SqliteColumns, SqliteRepo } from '@polis/be-app';
import { CompanyDayAr, CompanyDayArDef } from '@polis/domain/reports';
import type { CompanyDayRepo } from '../company-day/company-day.repo';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS companyDay (
    uuid TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    state BLOB NOT NULL
  ) STRICT;
`;

/** Час итога у компаний — `reports.db`, рядом с отчётами. */
export class CompanyDaySqliteRepo
  extends SqliteRepo<typeof CompanyDayArDef, CompanyDayAr>
  implements CompanyDayRepo
{
  constructor(filePath: string) {
    super(CompanyDayArDef, filePath, SCHEMA, CompanyDayAr.restore);
  }

  /** Ищут только по id. */
  protected columns(): SqliteColumns {
    return {};
  }
}
