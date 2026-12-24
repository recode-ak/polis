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
 * `parse_at` — когда разбору есть что делать; пусто — нечего.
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
  }
}
