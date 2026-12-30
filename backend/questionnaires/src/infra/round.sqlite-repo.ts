import type { Database } from 'bun:sqlite';
import { RoundAr, RoundArDef } from '@polis/domain/questionnaires';
import { SqliteRepository, type SqliteStore } from 'dmg-core/app/sqlite';
import type { RoundRepo } from '../round/round.repo';

/** `asked` — спрошенные: строка ищет свой круг и бывает только в одном. */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS "round" (
  uuid TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  polis TEXT NOT NULL,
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

  protected columns({ polisId }: RoundAr) {
    return { polis: polisId };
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
