import type { Database } from 'bun:sqlite';
import { RoundAr, RoundArDef } from '@polis/domain/questionnaires';
import type { Timestamp } from 'dmg-core';
import { SqliteRepository, type SqliteStore } from 'dmg-core/app/sqlite';
import type { RoundRepo } from '../round/round.repo';

/**
 * `closed` — записанный конец, `lagging` — отстала ли задача: по ним и по
 * сроку прогон находит свои круги. `asked` — спрошенные: строка ищет свой круг
 * и бывает только в одном.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS "round" (
  uuid TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  polis TEXT NOT NULL,
  app TEXT NOT NULL,
  expires INTEGER,
  closed INTEGER,
  lagging INTEGER NOT NULL,
  state TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS asked (
  asked_id TEXT PRIMARY KEY,
  round TEXT NOT NULL,
  person TEXT NOT NULL,
  finished INTEGER
);
CREATE INDEX IF NOT EXISTS asked_round ON asked (round);
`;

export class RoundSqliteRepo
  extends SqliteRepository<typeof RoundArDef, RoundAr>
  implements RoundRepo
{
  constructor(store: SqliteStore) {
    super(RoundArDef, store, SCHEMA, (state) => RoundAr.restore(state));
  }

  async findByAsked(askedId: string): Promise<RoundAr | undefined> {
    const [round] = await this.found(
      'WHERE uuid = (SELECT round FROM asked WHERE asked_id = ?)',
      askedId,
    );
    return round;
  }

  findUnsettled(at: Timestamp): Promise<RoundAr[]> {
    return this.found(
      'WHERE lagging = 1 OR (closed IS NULL AND expires <= ?)',
      at,
    );
  }

  findOpenOf(app: string, at: Timestamp): Promise<RoundAr[]> {
    return this.found(
      'WHERE app = ? AND closed IS NULL AND (expires IS NULL OR expires > ?) ORDER BY rowid',
      ...[app, at],
    );
  }

  protected columns(round: RoundAr) {
    const { polisId: polis, app, expiresAt, closedAt, isLagging } = round;
    return {
      ...{ polis, app, expires: expiresAt ?? null, closed: closedAt ?? null },
      lagging: isLagging ? 1 : 0,
    };
  }

  /** Занятый другим кругом `askedId` — исключение: его сверяет операция. */
  protected override writeBeside(db: Database, { uuid, asked }: RoundAr): void {
    db.query('DELETE FROM asked WHERE round = ?').run(uuid);
    const insert = db.query(
      'INSERT INTO asked (asked_id, round, person, finished) VALUES (?, ?, ?, ?)',
    );
    for (const { askedId, personId, finished } of asked) {
      insert.run(askedId, uuid, personId, finished?.at ?? null);
    }
  }
}
