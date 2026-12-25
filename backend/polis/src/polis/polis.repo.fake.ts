import { PolisAr, PolisArDef } from '@polis/domain/polis';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { PolisRepo } from './polis.repo';

/** Фейк порта `PolisRepo` для тестов UC; выборки сверяет `RepoContract`. */
export class PolisRepoFake
  extends MemoryRepo<PolisAr, StateOf<typeof PolisArDef>>
  implements PolisRepo
{
  constructor() {
    super(PolisArDef, PolisAr.restore);
  }

  findById = async (uuid: string) => this.restored(uuid);
  findAll = async () => this.where(() => true);
  findByName = async (name: string) =>
    this.where(() => true).find(
      (polis) => polis.parentId === undefined && polis.hasHeldName(name),
    );
}
