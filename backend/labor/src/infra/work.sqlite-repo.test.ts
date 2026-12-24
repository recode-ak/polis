import { describe, expect, it } from 'bun:test';
import { WorkAr } from '@polis/domain/labor';
import { VersionConflict } from 'dmg-core/app';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import { PROJECT, T0, workRow } from '../work/work.fixture';
import type { Period, WorkRepo } from '../work/work.repo';
import { WorkRepoFake } from '../work/work.repo.fake';
import { WorkSqliteRepo } from './work.sqlite-repo';

// Версию, сжатие, стирание и ошибки чтения держит `SqliteRepo`: их проверяет
// хранилище сессий. Здесь — своя таблица и выборка.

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
  });
});
