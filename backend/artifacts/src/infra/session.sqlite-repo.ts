import type { Database } from 'bun:sqlite';
import { type SqliteColumns, SqliteRepo } from '@polis/be-app';
import {
  SessionAr,
  SessionArDef,
  type SessionSource,
} from '@polis/domain/artifacts';
import type { Timestamp } from 'dmg-core';
import type { SessionRepo } from '../session/session.repo';

/**
 * Ключи ходов — своей таблицей: по ним узнают ход, пришедший в копии сессии.
 * `parse_at` — когда разбору есть что делать; пусто — нечего. По проектам
 * сессии: `in_flight` — работа идёт или ждёт записи, `told_at` — когда модель
 * последний раз назвала тему.
 */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS session (
    uuid TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    person TEXT NOT NULL,
    agent TEXT NOT NULL,
    name TEXT NOT NULL,
    parse_at INTEGER,
    unrecorded INTEGER NOT NULL,
    state BLOB NOT NULL,
    UNIQUE (person, agent, name)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS session_parse ON session (parse_at);
  CREATE INDEX IF NOT EXISTS session_unrecorded ON session (unrecorded);
  CREATE TABLE IF NOT EXISTS turn (
    key TEXT PRIMARY KEY,
    session TEXT NOT NULL
  ) STRICT, WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS session_project (
    session TEXT NOT NULL,
    project TEXT NOT NULL,
    in_flight INTEGER NOT NULL,
    told_at INTEGER,
    PRIMARY KEY (session, project)
  ) STRICT, WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS session_project_project
    ON session_project (project);
`;

/** Сессии — `artifacts.db`. */
export class SessionSqliteRepo
  extends SqliteRepo<typeof SessionArDef, SessionAr>
  implements SessionRepo
{
  constructor(filePath: string) {
    super(SessionArDef, filePath, SCHEMA, SessionAr.restore);
  }

  async findBySource({
    personId,
    agent,
    session,
  }: SessionSource): Promise<SessionAr | undefined> {
    const same = 'WHERE person = ? AND agent = ? AND name = ?';
    return this.found(same, personId, agent, session)[0];
  }

  async findByTurns(keys: readonly string[]): Promise<SessionAr[]> {
    // Списком JSON: число ключей не упирается в предел параметров запроса.
    const held =
      'WHERE uuid IN (SELECT session FROM turn WHERE key IN (SELECT value FROM json_each(?)))';
    return this.found(held, JSON.stringify(keys));
  }

  async findToParse(at: Timestamp): Promise<SessionAr[]> {
    return this.found('WHERE parse_at <= ?', at);
  }

  async findUnrecorded(): Promise<SessionAr[]> {
    return this.found('WHERE unrecorded = 1');
  }

  async findInFlight(projectIds: readonly string[]): Promise<SessionAr[]> {
    return this.found(ofProjects('in_flight = 1'), JSON.stringify(projectIds));
  }

  async findTold(projectId: string, since: Timestamp): Promise<SessionAr[]> {
    return this.found(
      ofProjects('told_at >= ?'),
      JSON.stringify([projectId]),
      since,
    );
  }

  protected columns(ar: SessionAr): SqliteColumns {
    const { personId, agent, session } = ar.source;
    return {
      person: personId,
      agent,
      name: session,
      parse_at: ar.nextParseAt() ?? null,
      unrecorded: ar.unrecorded().length > 0 ? 1 : 0,
    };
  }

  protected override writeBeside(db: Database, ar: SessionAr): void {
    const turn = db.query('INSERT OR IGNORE INTO turn VALUES (?, ?)');
    for (const key of ar.turnKeys()) turn.run(key, ar.uuid);

    db.run('DELETE FROM session_project WHERE session = ?', [ar.uuid]);
    const inFlight = new Set(ar.inFlight().map(({ projectId }) => projectId));
    const told = Map.groupBy(ar.told(), ({ projectId }) => projectId);
    const row = db.query('INSERT INTO session_project VALUES (?, ?, ?, ?)');
    for (const project of new Set([...inFlight, ...told.keys()])) {
      const moments = told.get(project)?.map(({ at }) => at);
      row.run(
        ar.uuid,
        project,
        inFlight.has(project) ? 1 : 0,
        moments ? Math.max(...moments) : null,
      );
    }
  }
}

const ofProjects = (condition: string) =>
  `WHERE uuid IN (SELECT session FROM session_project WHERE project IN (SELECT value FROM json_each(?)) AND ${condition})`;
