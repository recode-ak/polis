import { Database, type SQLQueryBindings } from 'bun:sqlite';
import { existsSync } from 'node:fs';
import {
  SessionAr,
  SessionArDef,
  type SessionSource,
} from '@polis/domain/artifacts';
import {
  type StoredRecord,
  VersionConflict,
  VersionedRepository,
} from 'dmg-core/app';
import * as v from 'valibot';
import type { SessionRepo } from '../session/session.repo';

/** Сколько ждать соседний процесс, мс: по умолчанию SQLite не ждёт вовсе. */
const PATIENCE = 5_000;

/**
 * Состояние — сжатый JSON, рядом — по чему ищут. Ключи ходов — своей таблицей:
 * по ним узнают ход, пришедший в копии сессии.
 */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS session (
    uuid TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    person TEXT NOT NULL,
    agent TEXT NOT NULL,
    name TEXT NOT NULL,
    state BLOB NOT NULL,
    UNIQUE (person, agent, name)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS turn (
    key TEXT PRIMARY KEY,
    session TEXT NOT NULL
  ) STRICT, WITHOUT ROWID;
`;

type Row = { readonly uuid: string; readonly state: Uint8Array<ArrayBuffer> };

/**
 * Сессии в SQLite (D-PL-30). Версию сверяет сам запрос записи, поэтому замок
 * каталога хранилищу не нужен: у второго процесса — `VersionConflict`. Журнал
 * — обычный, не WAL: в WAL стёртое жило бы до контрольной точки.
 */
export class SessionSqliteRepo
  extends VersionedRepository<SessionAr>
  implements SessionRepo
{
  readonly aggregate = SessionArDef;
  private db: Database | undefined;

  constructor(private readonly filePath: string) {
    super();
  }

  async findById(uuid: string): Promise<SessionAr | undefined> {
    return this.found('WHERE uuid = ?', uuid)[0];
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

  protected async stored(uuid: string): Promise<StoredRecord | undefined> {
    const row = this.open()
      .query<{ version: number }, [string]>(
        'SELECT version FROM session WHERE uuid = ?',
      )
      .get(uuid);
    return row ?? undefined;
  }

  protected async write(ar: SessionAr): Promise<void> {
    const db = this.open();
    db.transaction(() => {
      if (this.put(db, ar) === 0) {
        throw new VersionConflict(this.aggregate, ar.uuid);
      }
      const turn = db.query('INSERT OR IGNORE INTO turn VALUES (?, ?)');
      for (const key of ar.turnKeys()) turn.run(key, ar.uuid);
    }).immediate();
  }

  /** Сколько строк записано: ни одной — версия не та или сессия занята. */
  private put(db: Database, ar: SessionAr): number {
    const state = Bun.zstdCompressSync(JSON.stringify(ar.snapshot()));
    if (ar.storedVersion !== undefined) {
      const sql =
        'UPDATE session SET version = ?, state = ? WHERE uuid = ? AND version = ?';
      return db.query(sql).run(ar.version, state, ar.uuid, ar.storedVersion)
        .changes;
    }
    const { personId, agent, session } = ar.source;
    return db
      .query('INSERT OR IGNORE INTO session VALUES (?, ?, ?, ?, ?, ?)')
      .run(ar.uuid, ar.version, personId, agent, session, state).changes;
  }

  /** Сессии по условию; базы ещё нет — и сессий нет, заводить её незачем. */
  private found(where: string, ...params: SQLQueryBindings[]): SessionAr[] {
    if (!existsSync(this.filePath)) return [];
    return this.open()
      .query<Row, SQLQueryBindings[]>(
        `SELECT uuid, state FROM session ${where}`,
      )
      .all(...params)
      .map(restored);
  }

  private open(): Database {
    if (this.db) return this.db;
    const db = new Database(this.filePath, { create: true });
    db.run(`PRAGMA busy_timeout = ${PATIENCE}`);
    db.run('PRAGMA secure_delete = ON');
    db.run(SCHEMA);
    this.db = db;
    return db;
  }
}

/** Причину не прикладываем: в тексте разбора бывают слова сессии. */
function restored({ uuid, state }: Row): SessionAr {
  const broken = (where: string) =>
    new Error(`Сессию ${uuid} не прочесть: ${where}`);
  let row: unknown;
  try {
    row = JSON.parse(Bun.zstdDecompressSync(state).toString());
  } catch {
    throw broken('запись повреждена');
  }
  const parsed = v.safeParse(SessionArDef.state, row);
  if (parsed.success) return SessionAr.restore(parsed.output);
  // Незнакомое поле само бывает словом: называем только поля схемы.
  const names = Object.keys(SessionArDef.state.entries);
  const wrong = parsed.issues.map((i) => String(i.path?.[0]?.key));
  const known = names.filter((name) => wrong.includes(name));
  throw broken(`не по схеме — ${known.join(', ') || 'незнакомое поле'}`);
}
