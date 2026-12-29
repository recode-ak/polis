import { type SqliteColumns, SqliteRepo } from '@polis/be-app';
import { type Period, WorkAr, WorkArDef } from '@polis/domain/labor';
import type { WorkRepo } from '../work/work.repo';

/** `busy_*` — время, которое запись занимает: час человека длиннее хода. */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS work (
    uuid TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    project TEXT NOT NULL,
    person TEXT NOT NULL,
    ended_at INTEGER NOT NULL,
    busy_from INTEGER NOT NULL,
    busy_to INTEGER NOT NULL,
    state BLOB NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS work_project ON work (project, ended_at);
  CREATE INDEX IF NOT EXISTS work_person ON work (person, busy_to);
  CREATE INDEX IF NOT EXISTS work_person_ended ON work (person, ended_at);
`;

/** Список id одним параметром. */
const NAMED = '(SELECT value FROM json_each(?))';

const TOUCHES = 'busy_to >= ? AND busy_from < ?';

const bounds = ({ from = 0, to = Number.MAX_SAFE_INTEGER }: Period) =>
  [from, to] as const;

/** Записи работы — `labor.db`. */
export class WorkSqliteRepo
  extends SqliteRepo<typeof WorkArDef, WorkAr>
  implements WorkRepo
{
  constructor(filePath: string) {
    super(WorkArDef, filePath, SCHEMA, WorkAr.restore);
  }

  async findByProject(projectId: string, period: Period): Promise<WorkAr[]> {
    const where =
      'WHERE project = ? AND ended_at >= ? AND ended_at < ? ORDER BY ended_at DESC';
    return this.found(where, projectId, ...bounds(period));
  }

  async findByProjects(
    projectIds: readonly string[],
    period: Period,
  ): Promise<WorkAr[]> {
    const where = `WHERE project IN ${NAMED} AND ended_at >= ? AND ended_at < ?`;
    return this.found(where, JSON.stringify(projectIds), ...bounds(period));
  }

  async findByPerson(personId: string, period: Period): Promise<WorkAr[]> {
    const where = 'WHERE person = ? AND ended_at >= ? AND ended_at < ?';
    return this.found(where, personId, ...bounds(period));
  }

  async findByIds(uuids: readonly string[], period: Period): Promise<WorkAr[]> {
    const where = `WHERE uuid IN ${NAMED} AND ended_at >= ? AND ended_at < ?`;
    return this.found(where, JSON.stringify(uuids), ...bounds(period));
  }

  async findTouching(
    projectIds: readonly string[],
    period: Period,
  ): Promise<WorkAr[]> {
    const where = `WHERE project IN ${NAMED} AND ${TOUCHES} ORDER BY ended_at DESC`;
    return this.found(where, JSON.stringify(projectIds), ...bounds(period));
  }

  async findElsewhere(
    projectIds: readonly string[],
    people: readonly string[],
    period: Period,
  ): Promise<WorkAr[]> {
    const where = `WHERE person IN ${NAMED} AND project NOT IN ${NAMED} AND ${TOUCHES}`;
    const named = JSON.stringify(people);
    const own = JSON.stringify(projectIds);
    return this.found(where, named, own, ...bounds(period));
  }

  async findLast(projectIds: readonly string[]): Promise<WorkAr | undefined> {
    const where = `WHERE project IN ${NAMED} ORDER BY ended_at DESC LIMIT 1`;
    return this.found(where, JSON.stringify(projectIds))[0];
  }

  protected columns(ar: WorkAr): SqliteColumns {
    const { projectId, personId, endedAt, busy } = ar;
    return {
      project: projectId,
      person: personId,
      ended_at: endedAt,
      busy_from: busy.from,
      busy_to: busy.to,
    };
  }
}
