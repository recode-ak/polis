import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import {
  AnswerAr,
  type OpenRound,
  RoundAr,
} from '@polis/domain/questionnaires';
import { QuestionnairesModuleDef } from '@polis/domain/questionnaires/contract';
import { VersionConflict } from 'dmg-core/app';
import { SqliteStore } from 'dmg-core/app/sqlite';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import {
  BY_MENTOR,
  BY_STUDENT,
  mentorSays,
  openInput,
  ROUND,
  SCHOOL,
  STUDENT,
  T0,
  T1,
} from '../questionnaires.fixture';
import { AnswerSqliteRepo } from './answer.sqlite-repo';
import { questionnairesStore } from './questionnaires.store';
import { RoundSqliteRepo } from './round.sqlite-repo';

const dir = useTempDir('questionnaires-store-');
const file = () => dir().file('questionnaires.db');

/** Как новый процесс: своё соединение, те же данные. */
function opened() {
  const store = questionnairesStore({ path: file(), clock: () => T0 });
  const roundRepo = new RoundSqliteRepo(store);
  const answerRepo = new AnswerSqliteRepo(store);
  return { store, roundRepo, answerRepo };
}

function round(uuid = ROUND, more: Partial<OpenRound> = {}): RoundAr {
  const { roundId: _, ...rest } = openInput;
  const named = { ...rest, uuid, app: SCHOOL, ...more } as OpenRound;
  return expectOk(RoundAr.create(named, T0));
}

function answer(uuid: string, roundId = ROUND): AnswerAr {
  const made = expectOk(AnswerAr.create({ askedId: uuid, roundId }, T0));
  const { sheet, asked } = round().askedAt(BY_MENTOR) ?? {};
  if (!sheet || !asked) throw new Error('строки нет');
  const { askedId: _, said, ...place } = mentorSays;
  const questions = { sheet, people: asked.people };
  expectOk(made.say(questions, { place, said: said as never }, T1));
  return made;
}

/** Строки соседней таблицы, как они лежат. */
const rows = () => {
  const db = new Database(file(), { readonly: true });
  const all = db.query('SELECT * FROM asked ORDER BY finished').all();
  db.close();
  return all;
};

describe('база анкет', () => {
  it('круг и ответы читаются теми же; круг находит любой спрошенный', async () => {
    const { store, roundRepo, answerRepo } = opened();
    const [kept, said] = [round(), answer(BY_MENTOR)];
    const alien = answer(testUuid('x'), testUuid('other'));
    await store.commit(
      [
        roundRepo.writeOf(kept),
        answerRepo.writeOf(said),
        answerRepo.writeOf(alien),
      ],
      [],
    );
    const again = opened();
    for (const askedId of [BY_MENTOR, BY_STUDENT]) {
      const found = await again.roundRepo.findByAsked(askedId);
      expect(found?.snapshot()).toEqual(kept.snapshot());
    }
    expect(await again.roundRepo.findByAsked(ROUND)).toBeUndefined();
    const stored = await again.answerRepo.findByRound(ROUND);
    expect(stored.map((each) => each.snapshot())).toEqual([said.snapshot()]);
    expect(await again.roundRepo.checkRecords()).toBe(1);
    expect(await again.answerRepo.checkRecords()).toBe(2);
  });

  it('рядом — по строке на спрошенного; закончил — с мигом', async () => {
    const { store, roundRepo } = opened();
    const kept = round();
    await store.commit([roundRepo.writeOf(kept)], []);
    const changed = RoundAr.restore(kept.snapshot());
    expectOk(changed.finish(BY_STUDENT, { answered: true }, T1));
    await store.commit([roundRepo.writeOf(changed)], []);
    expect(rows()).toEqual([
      expect.objectContaining({ asked_id: BY_MENTOR, finished: null }),
      {
        ...{ asked_id: BY_STUDENT, round: ROUND, person: STUDENT },
        finished: T1,
      },
    ]);
  });

  it('прогону — просроченный и отставший; приложению — его открытые, от ранних', async () => {
    const { store, roundRepo } = opened();
    /** Круг, где задачи уже на месте. */
    const settled = (name: string, more: Partial<OpenRound> = {}) => {
      const asked = openInput.asked.map((each) => ({
        ...{ ...each, askedId: testUuid(`${name}-${each.askedId}`) },
      }));
      const made = round(testUuid(name), { asked, ...more } as never);
      const ids = made.asked.map(({ askedId }) => askedId);
      expectOk(made.markTasks(ids, 'open', T0));
      return made;
    };
    const [calm, due, alien] = [
      settled('calm'),
      settled('due', { expiresAt: T1 }),
      settled('alien', { app: 'u7-dev', expiresAt: T1 + 1 }),
    ];
    const lagging = round();
    const closed = settled('closed', { expiresAt: T1 });
    expectOk(closed.close('Вернулся', T0));
    const rows = closed.asked.map(({ askedId }) => askedId);
    expectOk(closed.markTasks(rows, 'closed', T0));
    const all = [calm, due, alien, lagging, closed];
    await store.commit(
      all.map((each) => roundRepo.writeOf(each)),
      [],
    );
    const again = opened().roundRepo;
    const ids = (found: RoundAr[]) => found.map(({ uuid }) => uuid).sort();
    const { uuid: late } = due;
    expect(ids(await again.findUnsettled(T1 - 1))).toEqual([ROUND]);
    expect(ids(await again.findUnsettled(T1))).toEqual([ROUND, late].sort());

    const open = async (app: string, at: number) =>
      (await again.findOpenOf(app, at)).map(({ uuid }) => uuid);
    expect(await open(SCHOOL, T1 - 1)).toEqual([calm.uuid, late, ROUND]);
    expect(await open(SCHOOL, T1)).toEqual([calm.uuid, ROUND]);
    expect(await open('u7-dev', T1)).toEqual([alien.uuid]);
  });

  it('askedId другого круга — вся запись не прошла, соседи целы', async () => {
    const { store, roundRepo } = opened();
    await store.commit([roundRepo.writeOf(round())], []);
    const second = round(testUuid('second'));
    expect(store.commit([roundRepo.writeOf(second)], [])).rejects.toThrow();
    expect(await opened().roundRepo.checkRecords()).toBe(1);
    const found = await roundRepo.findByAsked(BY_MENTOR);
    expect(found?.uuid).toBe(ROUND);
  });

  it('старая версия — конфликт, соседняя таблица прежняя', async () => {
    const { store, roundRepo } = opened();
    await store.commit([roundRepo.writeOf(round())], []);
    const stale = await opened().roundRepo.findById(ROUND);
    const fresh = await opened().roundRepo.findById(ROUND);
    if (!stale || !fresh) throw new Error('круга нет');
    expectOk(fresh.finish(BY_STUDENT, { answered: true }, T1));
    await store.commit([roundRepo.writeOf(fresh)], []);
    const before = rows();
    expectOk(stale.finish(BY_MENTOR, { answered: true }, T1));
    await expect(
      store.commit([roundRepo.writeOf(stale)], []),
    ).rejects.toBeInstanceOf(VersionConflict);
    expect(rows()).toEqual(before);
  });

  it('база помнит исходящие: открыть её без них — исключение', async () => {
    const { store, roundRepo } = opened();
    await store.commit([roundRepo.writeOf(round())], []);
    const modules = [QuestionnairesModuleDef];
    const plain = new SqliteStore({ path: file(), clock: () => T0, modules });
    expect(plain.state()).rejects.toThrow();
    expect(await opened().store.state()).toEqual({ new: 0, refused: 0 });
  });
});
