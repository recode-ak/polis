import { type SqliteColumns, SqliteRepo } from '@polis/be-app';
import { TrapAr, TrapArDef } from '@polis/domain/traps';
import type { TrapRepo } from '../trap/trap.repo';

/** `outdated` — 0 или 1: устаревшие не ищутся. */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS trap (
    uuid TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    no TEXT NOT NULL UNIQUE,
    outdated INTEGER NOT NULL,
    state BLOB NOT NULL
  ) STRICT;
`;

/** Ловушки — `traps.db`. */
export class TrapSqliteRepo
  extends SqliteRepo<typeof TrapArDef, TrapAr>
  implements TrapRepo
{
  constructor(filePath: string) {
    super(TrapArDef, filePath, SCHEMA, TrapAr.restore);
  }

  async findByNo(no: string): Promise<TrapAr | undefined> {
    return this.found('WHERE no = ?', no).at(0);
  }

  async findActing(): Promise<TrapAr[]> {
    return this.found('WHERE outdated = 0');
  }

  protected columns({ no, isOutdated }: TrapAr): SqliteColumns {
    return { no, outdated: isOutdated ? 1 : 0 };
  }
}
