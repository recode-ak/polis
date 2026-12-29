import { describe, expect, it } from 'bun:test';
import { TrapAr } from '@polis/domain/traps';
import type { Result } from 'dmg-core';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import type { TrapRepo } from '../trap/trap.repo';
import { TrapRepoFake } from '../trap/trap.repo.fake';
import { TrapSqliteRepo } from './trap.sqlite-repo';

const ANNA = testUuid('anna');
const dir = useTempDir('trap-repo-');
const file = () => dir().file('traps.db');
const create = (uuid: string, title = 'раз') =>
  expectOk(
    TrapAr.create(
      { uuid, by: ANNA, title, symptoms: ['ошибка'], cause: 'п', fix: 'р' },
      Date.UTC(2026, 11, 29),
    ),
  );

describe('TrapSqliteRepo', () => {
  const repos: [string, () => TrapRepo][] = [
    ['база', () => new TrapSqliteRepo(file())],
    ['фейк', () => new TrapRepoFake()],
  ];
  it.each(repos)(
    'по номеру — и устаревшая, в поиск — действующие: %s',
    async (_, make) => {
      const repo = make();
      const { no } = create(testUuid('two'));
      const change = async (act: (trap: TrapAr) => Result<void, unknown>) => {
        const trap = await repo.findByNo(no);
        if (!trap) throw new Error('ловушки нет');
        expect(act(trap).ok).toBe(true);
        await repo.save(trap);
      };
      await repo.save(create(testUuid('one')));
      await repo.save(create(testUuid('two'), 'два'));
      await change((trap) => trap.outdate('починили', ANNA, 2));

      const titles = async () =>
        (await repo.findActing()).map(({ title }) => title);
      expect(await titles()).toEqual(['раз']);
      expect((await repo.findByNo(no))?.title).toBe('два');
      expect(await repo.findByNo('K-20261229-нет')).toBeUndefined();

      await change((trap) => trap.edit({ fix: 'иначе' }, ANNA, 3));
      expect((await titles()).toSorted()).toEqual(['два', 'раз']);
    },
  );

  it('записи читаются все', async () => {
    const repo = new TrapSqliteRepo(file());
    await repo.save(create(testUuid('one')));
    expect(await repo.checkRecords()).toBe(1);
  });

  it('занятый номер второй ловушке не достаётся', async () => {
    const repo = new TrapSqliteRepo(file());
    await repo.save(create('0b6f2c1e-8a4d-4f3b-9c2e-1d5a7b9e3f10'));
    const same = create('1b6f2c1e-8a4d-4f3b-9c2e-1d5a7b9e3f10', 'два');
    await expect(repo.save(same)).rejects.toThrow();
    expect(await repo.checkRecords()).toBe(1);
  });
});
