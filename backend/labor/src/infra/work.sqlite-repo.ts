import { type SqliteColumns, SqliteRepo } from '@polis/be-app';
import { WorkAr, WorkArDef } from '@polis/domain/labor';
import type { Period, WorkRepo } from '../work/work.repo';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS work (
    uuid TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    project TEXT NOT NULL,
    ended_at INTEGER NOT NULL,
    state BLOB NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS work_project ON work (project, ended_at);
`;

/** Записи работы — `labor.db`. */
export class WorkSqliteRepo
  extends SqliteRepo<typeof WorkArDef, WorkAr>
  implements WorkRepo
{
  constructor(filePath: string) {
    super(WorkArDef, filePath, SCHEMA, WorkAr.restore);
  }

  async findByProject(
    projectId: string,
    { from = 0, to = Number.MAX_SAFE_INTEGER }: Period,
  ): Promise<WorkAr[]> {
    const where =
      'WHERE project = ? AND ended_at >= ? AND ended_at < ? ORDER BY ended_at DESC';
    return this.found(where, projectId, from, to);
  }

  protected columns(ar: WorkAr): SqliteColumns {
    return { project: ar.projectId, ended_at: ar.endedAt };
  }
}
