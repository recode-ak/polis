import { expect, it } from 'bun:test';
import { PolisAr } from '@polis/domain/polis';
import { expectOk, testUuid } from 'dmg-core/testing';
import { PolisMemoryRepo } from './polis.memory-repo';

const LEADER = testUuid('anna');
const T0 = Date.UTC(2026, 11, 23);

it('компании в памяти: данные при сборке читаются, правка видна следующему чтению', async () => {
  const input = { uuid: testUuid('polis'), name: 'Мастерская' };
  const made = PolisAr.create(
    { ...input, leaderId: LEADER, basis: 'чиним' },
    LEADER,
    T0,
  );
  const repo = new PolisMemoryRepo([expectOk(made)]);

  const polis = await repo.findByName('мастерская');
  if (!polis) throw new Error('компании нет');
  expectOk(polis.rename('Пекарня', LEADER, T0));
  await repo.save(polis);

  const all = await repo.findAll();
  expect(all.map((found) => found.details().name)).toEqual(['Пекарня']);
});
