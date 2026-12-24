import { WorkAr, WorkArDef } from '@polis/domain/labor';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { Period, WorkRepo } from './work.repo';

/** Фейк порта `WorkRepo`; выборки сверяет тест настоящего хранилища. */
export class WorkRepoFake
  extends MemoryRepo<WorkAr, StateOf<typeof WorkArDef>>
  implements WorkRepo
{
  constructor() {
    super(WorkArDef, WorkAr.restore);
  }

  findById = async (uuid: string) => this.restored(uuid);

  findByProject = async (
    projectId: string,
    { from = Number.NEGATIVE_INFINITY, to = Number.POSITIVE_INFINITY }: Period,
  ) =>
    this.where((row) => row.projectId === projectId)
      .filter(({ endedAt }) => endedAt >= from && endedAt < to)
      .toSorted((a, b) => b.endedAt - a.endedAt);
}
