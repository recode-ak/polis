import { expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PolisAr, type PolisArDef } from '@polis/domain/polis';
import type { StateOf } from 'dmg-core';
import { expectOk, RepoContract, testUuid } from 'dmg-core/testing';
import type { PolisRepo } from '../polis/polis.repo';
import { PolisRepoFake } from '../polis/polis.repo.fake';
import { PolisJsonRepo } from './polis.json-repo';

type PolisRow = StateOf<typeof PolisArDef>;

const LEADER = testUuid('nurbolat');
const T0 = Date.UTC(2026, 11, 23);
const [U1, U2] = [testUuid(1), testUuid(2)];

const create = (uuid: string, name = 'u7-dev') =>
  expectOk(
    PolisAr.create({ uuid, name, leaderId: LEADER, basis: 'код' }, LEADER, T0),
  );

const renamed = create(U1);
expectOk(renamed.rename('u7', LEADER, T0));

const rows = [
  create(U1, 'gis-expert').snapshot(),
  create(U2, 'u7-dev').snapshot(),
];

new RepoContract<PolisAr, PolisRow, PolisRepo>({
  name: 'PolisJsonRepo',
  real: (path) => new PolisJsonRepo(path),
  fake: () => new PolisRepoFake(),
  sample: (uuid) => create(uuid),
  restore: PolisAr.restore,
  queries: [
    {
      name: 'findAll',
      rows,
      ask: (repo) => repo.findAll(),
      expect: [U1, U2],
    },
    {
      name: 'findByName: регистр не в счёт',
      rows,
      ask: async (repo) => [(await repo.findByName('U7-dev')) ?? { uuid: '' }],
      expect: [U2],
    },
    {
      name: 'findByName: нет такой',
      rows,
      ask: async (repo) => {
        const found = await repo.findByName('u7');
        return found ? [found] : [];
      },
      expect: [],
    },
    {
      name: 'findByName: по прежнему имени — та же; похожее имя новой не мешает',
      rows: [create(U2, 'u7-dev 2').snapshot(), renamed.snapshot()],
      ask: async (repo) => {
        const found = await repo.findByName(' U7-Dev ');
        return found ? [found] : [];
      },
      expect: [U1],
    },
  ],
}).describe();

it('поле другой версии — отказ чтения, а не потеря: так встретит и прежний файл с записями', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'polis-repo-'));
  try {
    const path = join(dir, 'polis.polis.json');
    const repo = new PolisJsonRepo(path);
    const row = create(U1).snapshot();
    await Bun.write(path, JSON.stringify([row]));
    expect(await repo.findAll()).toHaveLength(1);

    const former = { ...row, records: [] };
    await Bun.write(path, JSON.stringify([former]));
    await expect(repo.findAll()).rejects.toThrow('records');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
