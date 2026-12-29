import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import { type Period, WorkAr } from '@polis/domain/labor';
import { VersionConflict } from 'dmg-core/app';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import { ANN, PROJECT, T0, workRow } from '../work/work.fixture';
import type { WorkRepo } from '../work/work.repo';
import { WorkRepoFake } from '../work/work.repo.fake';
import { WorkSqliteRepo } from './work.sqlite-repo';

// Версию, сжатие, стирание и ошибки чтения держит `SqliteRepo`: их проверяет
// хранилище сессий. Здесь — своя таблица и выборка.

const HOUR = 60 * 60_000;
/** Сколько длится час человека без следующей реплики. */
const QUARTER = 15 * 60_000;
const dir = useTempDir('work-repo-');
const create = (...args: Parameters<typeof workRow>) => {
  const {
    version: _,
    createdAt: __,
    updatedAt: ___,
    ...input
  } = workRow(...args);
  return expectOk(WorkAr.create(input, T0));
};

describe('WorkSqliteRepo', () => {
  it('запись читается той же; вторая с тем же номером — конфликт', async () => {
    const file = dir().file('labor.db');
    const work = create('a');
    await new WorkSqliteRepo(file).save(work);
    const repo = new WorkSqliteRepo(file);
    const stored = await repo.findById(work.uuid);
    expect(stored?.snapshot()).toEqual(work.snapshot());
    await expect(repo.save(create('a'))).rejects.toBeInstanceOf(
      VersionConflict,
    );
  });

  it('О35: база прежней версии, без индекса, открывается: записи целы, индекс есть', async () => {
    const file = dir().file('labor.db');
    const work = create('a');
    await new WorkSqliteRepo(file).save(work);
    const db = new Database(file);
    db.run('DROP INDEX work_person_ended');
    db.close();
    const found = await new WorkSqliteRepo(file).findByPerson(ANN, {});
    const plan = new Database(file, { readonly: true })
      .query(
        'EXPLAIN QUERY PLAN SELECT state FROM work WHERE person = ? AND ended_at >= ? AND ended_at < ?',
      )
      .all(ANN, 0, T0 + 1);
    expect(found.map((row) => row.snapshot())).toEqual([work.snapshot()]);
    expect(plan).toMatchObject([
      { detail: expect.stringContaining('work_person_ended') },
    ]);
  });
});

describe.each([
  ['настоящий', () => new WorkSqliteRepo(dir().file('labor.db'))],
  ['фейк', () => new WorkRepoFake()],
] as const)('WorkRepo, выборка: %s', (_name, make) => {
  it('findByProject: свой проект, конец в промежутке, новые сверху', async () => {
    const repo: WorkRepo = make();
    for (const [name, at] of [
      ['b', 20],
      ['a', 10],
      ['c', 30],
    ] as const) {
      await repo.save(create(name, T0 + at));
    }
    const alien = { projectId: testUuid('other') };
    await repo.save(create('d', T0 + 20, alien));
    const ask = async (period: Period = {}) =>
      (await repo.findByProject(PROJECT, period)).map(
        (work) => work.endedAt - T0,
      );
    expect(await ask()).toEqual([30, 20, 10]);
    expect(await ask({ from: T0 + 20 })).toEqual([30, 20]);
    expect(await ask({ to: T0 + 20 })).toEqual([10]);
    expect(await ask({ from: T0 + 10, to: T0 + 30 })).toEqual([20, 10]);
    const last = async (...projectIds: string[]) =>
      (await repo.findLast(projectIds))?.uuid;
    expect(await last(PROJECT)).toBe(testUuid('c'));
    expect(await last(testUuid('нет'))).toBeUndefined();
    await repo.save(create('e', T0 + 40, alien));
    expect(await last(PROJECT)).toBe(testUuid('c'));
    expect(await last(PROJECT, alien.projectId)).toBe(testUuid('e'));
  });

  it('findByProjects: названные дела, начало входит, конец — нет; назвали дважды — запись одна; ни одного — пусто', async () => {
    const repo: WorkRepo = make();
    const [other, alien] = [testUuid('other'), testUuid('alien')];
    await repo.save(create('a', T0));
    await repo.save(create('b', T0 + 9, { projectId: other }));
    await repo.save(create('c', T0 + 5, { projectId: alien }));
    await repo.save(create('d', T0 + 10));
    await repo.save(create('e', T0 - 1));
    const period = { from: T0, to: T0 + 10 };
    const ask = async (projectIds: string[]) =>
      (await repo.findByProjects(projectIds, period)).map(({ uuid }) => uuid);
    expect(new Set(await ask([PROJECT, other]))).toEqual(
      new Set([testUuid('a'), testUuid('b')]),
    );
    expect(await ask([PROJECT, PROJECT])).toEqual([testUuid('a')]);
    expect(await ask([])).toEqual([]);
  });

  it('findByPerson: его работа во всех делах, начало входит, конец — нет', async () => {
    const repo: WorkRepo = make();
    const oleg = { personId: testUuid('oleg') };
    await repo.save(create('a', T0));
    await repo.save(create('b', T0 + 9, { projectId: testUuid('other') }));
    await repo.save(create('c', T0 + 5, oleg));
    await repo.save(create('d', T0 + 10));
    await repo.save(create('e', T0 - 1));
    const period = { from: T0, to: T0 + 10 };
    const ask = async (personId: string) =>
      (await repo.findByPerson(personId, period)).map(({ uuid }) => uuid);
    expect(new Set(await ask(ANN))).toEqual(
      new Set([testUuid('a'), testUuid('b')]),
    );
    expect(await ask(oleg.personId)).toEqual([testUuid('c')]);
    expect(await ask(testUuid('никто'))).toEqual([]);
  });

  it('findByIds: названные, начало входит, конец — нет; без промежутка — все', async () => {
    const repo: WorkRepo = make();
    for (const [name, at] of [
      ['a', 0],
      ['b', 9],
      ['c', 10],
      ['d', 5],
    ] as const) {
      await repo.save(create(name, T0 + at));
    }
    const named = ['a', 'b', 'c', 'нет'].map((name) => testUuid(name));
    const ask = async (uuids: string[], period: Period = {}) =>
      new Set((await repo.findByIds(uuids, period)).map(({ uuid }) => uuid));
    expect(await ask(named)).toEqual(new Set(named.slice(0, 3)));
    expect(await ask(named, { from: T0 + 1, to: T0 + 10 })).toEqual(
      new Set([testUuid('b')]),
    );
    expect(await ask([])).toEqual(new Set());
  });

  it('время касается промежутка: и час человека, что длиннее хода; свои и чужие — порознь', async () => {
    const repo: WorkRepo = make();
    const oleg = { personId: testUuid('oleg') };
    const other = { projectId: testUuid('other') };
    const said = (from: number) => ({
      turns: [
        {
          startedAt: T0 + from,
          endedAt: T0 + from + 5,
          reply: 'human' as const,
        },
      ],
    });
    await repo.save(create('a', T0, said(10)));
    await repo.save(create('b', T0, { ...said(HOUR), ...oleg }));
    await repo.save(create('c', T0, { ...said(20), ...other }));
    await repo.save(create('d', T0, { ...said(20), ...other, ...oleg }));
    const ids = (works: WorkAr[]) => works.map(({ uuid }) => uuid);
    const touching = async (from?: number, to?: number) =>
      ids(
        await repo.findTouching([PROJECT], {
          ...(from !== undefined && { from: T0 + from }),
          ...(to !== undefined && { to: T0 + to }),
        }),
      );
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(testUuid) as string[];
    expect(await touching()).toEqual([b, a] as string[]);
    expect(await touching(16, 20)).toEqual([a] as string[]);
    expect(await touching(10 + QUARTER, HOUR)).toEqual([a] as string[]);
    expect(await touching(11 + QUARTER, HOUR)).toEqual([]);
    expect(await touching(HOUR - 1)).toEqual([b] as string[]);
    expect(await touching(undefined, 10)).toEqual([]);
    expect(await touching(undefined, 11)).toEqual([a] as string[]);

    const elsewhere = async (people: string[], from = 0) =>
      ids(await repo.findElsewhere([PROJECT], people, { from: T0 + from }));
    expect(await elsewhere([ANN])).toEqual([c] as string[]);
    expect(new Set(await elsewhere([ANN, oleg.personId]))).toEqual(
      new Set([c, d] as string[]),
    );
    expect(await elsewhere([ANN], HOUR)).toEqual([]);
    expect(await elsewhere([])).toEqual([]);

    // Два дела разом: новые сверху по обоим, и «в другом» — ни в одном из них.
    const both = [PROJECT, other.projectId];
    const [first, ...rest] = ids(await repo.findTouching(both, {}));
    expect(first).toBe(b as string);
    expect(new Set(rest)).toEqual(new Set([a, c, d] as string[]));
    expect(rest.at(-1)).toBe(a as string);
    expect(await repo.findElsewhere(both, [ANN], {})).toEqual([]);
  });
});
