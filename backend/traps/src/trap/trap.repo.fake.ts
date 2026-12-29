import { TrapAr, TrapArDef } from '@polis/domain/traps';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { TrapRepo } from './trap.repo';

/** Фейк порта `TrapRepo`; сверяет его тест настоящего хранилища. */
export class TrapRepoFake
  extends MemoryRepo<TrapAr, StateOf<typeof TrapArDef>>
  implements TrapRepo
{
  constructor() {
    super(TrapArDef, TrapAr.restore);
  }

  findByNo = async (no: string) => this.where((state) => state.no === no).at(0);

  findActing = async () => this.where((state) => !state.outdated);
}
