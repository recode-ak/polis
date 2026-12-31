import { Database } from 'bun:sqlite';
import { expect, it } from 'bun:test';
import { ActivityAr, type OpenActivity } from '@polis/domain/activities';
import { VersionConflict } from 'dmg-core/app';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import {
  ACTIVITY,
  ALIEN,
  AUTHOR,
  FIX,
  GOAL,
  GROUP,
  MARK,
  MENTOR,
  openInput,
  PEER,
  SCHOOL,
  T0,
  T1,
  T2,
  VERA,
} from '../activities.fixture';
import { activitiesStore } from './activities.store';
import { ActivitySqliteRepo } from './activity.sqlite-repo';

const dir = useTempDir('activities-store-');
const file = () => dir().file('activities.db');

/** Как новый процесс: своё соединение, те же данные. */
function opened() {
  const store = activitiesStore({ path: file(), clock: () => T0 });
  return { store, repo: new ActivitySqliteRepo(store) };
}

function activity(uuid = ACTIVITY): ActivityAr {
  const { activityId: _, ...said } = openInput;
  const named = { ...said, uuid, app: SCHOOL, polisId: GROUP } as OpenActivity;
  return expectOk(ActivityAr.create(named, { at: T0, by: AUTHOR }));
}

/** Строки таблицы, как они лежат. */
const rows = (table: string) => {
  const db = new Database(file(), { readonly: true });
  const all = db.query(`SELECT * FROM "${table}" ORDER BY rowid`).all();
  db.close();
  return all;
};

const save = async (each: ActivityAr) => {
  const { store, repo } = opened();
  await store.commit([repo.writeOf(each)], []);
};
const load = async (uuid = ACTIVITY) => {
  const found = await opened().repo.findById(uuid);
  if (!found) throw new Error('мероприятия нет');
  return found;
};

it('новый процесс читает то же; чужого id нет', async () => {
  const kept = activity();
  await save(kept);
  expect((await load()).snapshot()).toEqual(kept.snapshot());
  const { repo } = opened();
  expect(await repo.findById(testUuid('no'))).toBeUndefined();
  expect(await repo.checkRecords()).toBe(1);
});

it('рядом — дело, полис, исход и по строке на человека; соседнее цело', async () => {
  const other = testUuid('second');
  await save(activity(other));
  const kept = activity();
  const now = { at: T2 };
  const vera = { personId: VERA, answer: FIX };
  expectOk(kept.mark({ personId: VERA, state: 'taken', at: T0 }, now));
  expectOk(kept.mark({ ...vera, state: 'done', at: T1 }, now));
  expectOk(kept.mark({ personId: VERA, state: 'again', at: T2 }, now));
  const alien = { personId: ALIEN, as: PEER };
  expectOk(kept.mark({ ...alien, state: 'done', at: T1 }, now));
  await save(kept);
  const row = {
    ...{ uuid: ACTIVITY, about_kind: 'project', about: GOAL, polis: GROUP },
    ...{ app: SCHOOL, kind: 'review', opened_by: AUTHOR, opened: T0 },
  };
  expect(rows('activity')).toEqual([
    expect.objectContaining({ ...row, uuid: other }),
    expect.objectContaining({ ...row, closed: null, outcome: null }),
  ]);
  const invited = { state: 'invited', invited: T0, taken: null, done: null };
  const peer = { role: 'peer', label: PEER.label };
  const mentor = { role: 'mentor', label: MENTOR.label };
  const line = { activity: ACTIVITY, ...peer };
  expect(rows('person')).toEqual([
    { activity: other, person: VERA, ...peer, ...invited },
    { activity: other, person: MARK, ...mentor, ...invited },
    {
      ...{ ...line, person: VERA, state: 'again' },
      ...{ invited: T0, taken: T0, done: T1 },
    },
    { ...line, person: MARK, ...mentor, ...invited },
    {
      ...{ ...line, person: ALIEN, state: 'done' },
      ...{ invited: null, taken: null, done: T1 },
    },
  ]);

  const ended = await load();
  expectOk(ended.close({ outcome: 'failed' }, { at: T2 }));
  await save(ended);
  expect(rows('activity')).toContainEqual(
    expect.objectContaining({ ...row, closed: T2, outcome: 'failed' }),
  );
  expect(rows('person')).toHaveLength(5);
});

it('«взял» и «сделал» — впервые, сколько бы раз ни повторились', async () => {
  const kept = activity();
  const now = { at: T2 };
  const vera = { personId: VERA };
  expectOk(kept.mark({ ...vera, state: 'taken', at: T0 }, now));
  expectOk(kept.mark({ ...vera, state: 'declined', at: T1 }, now));
  expectOk(kept.mark({ ...vera, state: 'taken', at: T2 }, now));
  const mark = { personId: MARK };
  expectOk(kept.mark({ ...mark, state: 'done', at: T0 }, now));
  expectOk(kept.mark({ ...mark, state: 'again', at: T1 }, now));
  expectOk(kept.mark({ ...mark, state: 'done', at: T2 }, now));
  await save(kept);
  expect(rows('person')).toMatchObject([
    { person: VERA, state: 'taken', taken: T0, done: null },
    { person: MARK, state: 'done', taken: null, done: T0 },
  ]);
});

it('«меня не было» читает новый процесс; рядом — absent, а «сделал» остаётся', async () => {
  const kept = activity();
  const now = { at: T1, by: MARK };
  expectOk(kept.mark({ personId: VERA, state: 'done' }, now));
  expectOk(kept.sayAbsent({ at: T2, by: VERA }));
  await save(kept);
  const same = await load();
  expect(same.snapshot()).toEqual(kept.snapshot());
  expect(same.people[0]).toMatchObject({ state: 'absent', since: T2 });
  expect(rows('person')).toMatchObject([
    { person: VERA, state: 'absent', invited: T0, taken: null, done: T1 },
    { person: MARK, state: 'invited' },
  ]);
  const { repo } = opened();
  const { found } = await repo.findListed({ states: ['absent'] });
  expect(found.map(({ uuid }) => uuid)).toEqual([ACTIVITY]);
  expect(await repo.count({ personIds: [VERA] })).toEqual([]);
  expect(await repo.count({ personIds: [MARK] })).toHaveLength(1);
});

it('старая версия — конфликт, соседняя таблица прежняя', async () => {
  await save(activity());
  const [stale, fresh] = [await load(), await load()];
  expectOk(fresh.mark({ personId: VERA, state: 'taken' }, { at: T1 }));
  await save(fresh);
  const before = rows('person');
  expectOk(stale.mark({ personId: MARK, state: 'taken' }, { at: T1 }));
  await expect(save(stale)).rejects.toBeInstanceOf(VersionConflict);
  expect(rows('person')).toEqual(before);
});

it('дважды заведённое — конфликт, верна первая запись', async () => {
  await save(activity());
  await expect(save(activity())).rejects.toBeInstanceOf(VersionConflict);
  expect(rows('person')).toHaveLength(2);
});

it('страница читает только своё: прочие лишь считаются', async () => {
  const [old, fresh] = [testUuid('old'), testUuid('fresh')];
  await save(activity(old));
  await save(activity(fresh));
  const db = new Database(file());
  db.run("UPDATE activity SET state = '{}' WHERE uuid = ?", [old]);
  db.close();
  const { repo } = opened();
  const { found, total } = await repo.findListed({ limit: 1 });
  expect(found.map(({ uuid }) => uuid)).toEqual([fresh]);
  expect(total).toBe(2);
  await expect(repo.findListed({})).rejects.toThrow('Мероприятие');
});

it('базы ещё нет — пусто', async () => {
  const none = { found: [], total: 0 };
  expect(await opened().repo.findListed({ open: true })).toEqual(none);
  expect(await opened().repo.count({ personIds: [VERA] })).toEqual([]);
});
