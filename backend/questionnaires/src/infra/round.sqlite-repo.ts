import type { Database } from 'bun:sqlite';
import { RoundAr, RoundArDef } from '@polis/domain/questionnaires';
import type { Timestamp } from 'dmg-core';
import { SqliteRepository, type SqliteStore } from 'dmg-core/app/sqlite';
import type { AboutFilter, RoundFilter, RoundRepo } from '../round/round.repo';

/**
 * `closed` — записанный конец, `lagging` — отстала ли задача: по ним и по
 * сроку прогон находит свои круги. `asked` — спрошенные: строка ищет свой круг
 * и бывает только в одном. `about` — о ком спросили эту строку и есть ли что показать;
 * `code` — метка, у сказанного о себе её нет.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS "round" (
  uuid TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  polis TEXT NOT NULL,
  app TEXT NOT NULL,
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  opened INTEGER NOT NULL,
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
CREATE INDEX IF NOT EXISTS asked_person ON asked (person, round);
CREATE TABLE IF NOT EXISTS about (
  round TEXT NOT NULL,
  person TEXT NOT NULL,
  code TEXT,
  said INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS about_round ON about (round);
CREATE INDEX IF NOT EXISTS about_person ON about (person, round);
`;

/** Когда круг кончился к мигу `$at`: то же, что `ended` у круга. */
const ENDED = 'COALESCE(closed, CASE WHEN expires <= $at THEN expires END)';
const NEWEST = `ORDER BY COALESCE(${ENDED}, opened) DESC, rowid DESC`;

/** Условие не названо — годится всё. */
const isAny = (param: string, where: string) =>
  `(${param} IS NULL OR ${where})`;
const isOneOf = (column: string, param: string) =>
  `${column} IN (SELECT value FROM json_each(${param}))`;

const LISTED = `WHERE ${[
  isAny('$app', 'app = $app'),
  isAny('$polisIds', isOneOf('polis', '$polisIds')),
  isAny('$kind', 'kind = $kind'),
  isAny('$keys', isOneOf('key', '$keys')),
  isAny('$open', `(${ENDED} IS NULL) = $open`),
  isAny('$closedAfter', `${ENDED} > $closedAfter`),
  isAny(
    '$askedPersonId',
    'uuid IN (SELECT round FROM asked WHERE person = $askedPersonId)',
  ),
  isAny(
    '$aboutIds',
    `(${ENDED} IS NOT NULL AND uuid IN (SELECT round FROM about WHERE code IS NOT NULL AND ${isOneOf('person', '$aboutIds')}))`,
  ),
].join(' AND ')} ${NEWEST}`;

const WITH_ANSWERS = `WHERE ${[
  `${ENDED} IS NOT NULL`,
  isAny('$polisIds', isOneOf('polis', '$polisIds')),
  `uuid IN (SELECT round FROM about WHERE said = 1 AND ${isOneOf('person', '$personIds')} AND ${isAny('$asCodes', isOneOf('code', '$asCodes'))})`,
].join(' AND ')} ${NEWEST}`;

const listOf = (values: readonly string[] | undefined) =>
  values ? JSON.stringify(values) : null;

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

  findListed(filter: RoundFilter, at: Timestamp): Promise<RoundAr[]> {
    const { app, kind, askedPersonId, open, closedAfter } = filter;
    return this.found(LISTED, {
      $at: at,
      $app: app ?? null,
      $polisIds: listOf(filter.polisIds),
      $kind: kind ?? null,
      $keys: listOf(filter.keys),
      $open: open ?? null,
      $closedAfter: closedAfter ?? null,
      $askedPersonId: askedPersonId ?? null,
      $aboutIds: listOf(filter.aboutIds),
    });
  }

  findWithAnswers(
    { personIds, polisIds, asCodes }: AboutFilter,
    at: Timestamp,
  ): Promise<RoundAr[]> {
    return this.found(WITH_ANSWERS, {
      $at: at,
      $personIds: listOf(personIds),
      $polisIds: listOf(polisIds),
      $asCodes: listOf(asCodes),
    });
  }

  protected columns(round: RoundAr) {
    const { polisId: polis, app, expiresAt, closedAt, isLagging } = round;
    const { kind, key } = round.occasion;
    return {
      ...{ polis, app, kind, key, opened: round.openedAt },
      ...{ expires: expiresAt ?? null, closed: closedAt ?? null },
      lagging: isLagging ? 1 : 0,
    };
  }

  /** Занятый другим кругом `askedId` — исключение: его сверяет операция. */
  protected override writeBeside(db: Database, round: RoundAr): void {
    const { uuid, asked, mentions } = round;
    db.query('DELETE FROM asked WHERE round = ?').run(uuid);
    const insert = db.query(
      'INSERT INTO asked (asked_id, round, person, finished) VALUES (?, ?, ?, ?)',
    );
    for (const { askedId, personId, finished } of asked) {
      insert.run(askedId, uuid, personId, finished?.at ?? null);
    }
    db.query('DELETE FROM about WHERE round = ?').run(uuid);
    const mention = db.query(
      'INSERT INTO about (round, person, code, said) VALUES (?, ?, ?, ?)',
    );
    for (const { personId, as, told } of mentions) {
      mention.run(uuid, personId, as?.code ?? null, told ? 1 : 0);
    }
  }
}
