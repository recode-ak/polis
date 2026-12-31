import { AnswerAr, AnswerArDef } from '@polis/domain/questionnaires';
import { SqliteRepository, type SqliteStore } from 'dmg-core/app/sqlite';
import type { AnswerRepo } from '../answer/answer.repo';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS "answer" (
  uuid TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  round TEXT NOT NULL,
  state TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS answer_round ON "answer" (round);
`;

export class AnswerSqliteRepo
  extends SqliteRepository<typeof AnswerArDef, AnswerAr>
  implements AnswerRepo
{
  constructor(store: SqliteStore) {
    super(AnswerArDef, store, SCHEMA, (state) => AnswerAr.restore(state));
  }

  findByIds(uuids: readonly string[]): Promise<AnswerAr[]> {
    return this.found(
      'WHERE uuid IN (SELECT value FROM json_each(?))',
      JSON.stringify(uuids),
    );
  }

  findByRound(roundId: string): Promise<AnswerAr[]> {
    return this.found('WHERE round = ?', roundId);
  }

  protected columns({ roundId }: AnswerAr) {
    return { round: roundId };
  }
}
