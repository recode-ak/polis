import type { Database } from 'bun:sqlite';
import { ActivityAr, ActivityArDef } from '@polis/domain/activities';
import { SqliteRepository, type SqliteStore } from 'dmg-core/app/sqlite';
import type { ActivityRepo } from '../activity/activity.repo';

/**
 * `person` — кого звали и кто пришёл сам: код роли, где он сейчас и когда
 * позвали, впервые взял и впервые сделал; `NULL` — такого не было. Отборы и
 * счёт пойдут по этим строкам, а отметки целиком лежат в `state`.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS activity (
  uuid TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  about_kind TEXT NOT NULL,
  about TEXT NOT NULL,
  polis TEXT NOT NULL,
  app TEXT NOT NULL,
  kind TEXT NOT NULL,
  opened_by TEXT,
  opened INTEGER NOT NULL,
  closed INTEGER,
  outcome TEXT,
  state TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS person (
  activity TEXT NOT NULL,
  person TEXT NOT NULL,
  role TEXT NOT NULL,
  state TEXT NOT NULL,
  invited INTEGER,
  taken INTEGER,
  done INTEGER,
  PRIMARY KEY (activity, person)
);
`;

export class ActivitySqliteRepo
  extends SqliteRepository<typeof ActivityArDef, ActivityAr>
  implements ActivityRepo
{
  constructor(store: SqliteStore) {
    super(ActivityArDef, store, SCHEMA, (state) => ActivityAr.restore(state));
  }

  protected columns(activity: ActivityAr) {
    const { about, polisId: polis, app, kind, closed } = activity;
    return {
      ...{ about_kind: about.kind, about: about.id, polis, app, kind },
      ...{ opened_by: activity.openedBy ?? null, opened: activity.openedAt },
      ...{ closed: closed?.at ?? null, outcome: closed?.outcome ?? null },
    };
  }

  protected override writeBeside(db: Database, activity: ActivityAr): void {
    const { uuid, people } = activity;
    db.query('DELETE FROM person WHERE activity = ?').run(uuid);
    const insert = db.query(
      'INSERT INTO person (activity, person, role, state, invited, taken, done) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    for (const { personId, as, state, invitedAt, marks } of people) {
      const first = (said: 'taken' | 'done') =>
        marks.find((each) => each.state === said)?.at ?? null;
      insert.run(
        ...[uuid, personId, as.code, state],
        ...[invitedAt ?? null, first('taken'), first('done')],
      );
    }
  }
}
