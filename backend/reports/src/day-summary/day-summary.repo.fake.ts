import { DaySummaryAr, DaySummaryArDef } from '@polis/domain/reports';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { DaySummaryRepo } from './day-summary.repo';

/** Фейк порта `DaySummaryRepo`; сверяет его тест настоящего хранилища. */
export class DaySummaryRepoFake
  extends MemoryRepo<DaySummaryAr, StateOf<typeof DaySummaryArDef>>
  implements DaySummaryRepo
{
  constructor() {
    super(DaySummaryArDef, DaySummaryAr.restore);
  }

  findById = async (uuid: string) => this.restored(uuid);

  findByIds = async (uuids: readonly string[]) =>
    this.where(({ uuid }) => uuids.includes(uuid));

  findByPolis = async (polisId: string, from: string, to: string) =>
    this.where(
      (row) => row.polisId === polisId && row.day >= from && row.day <= to,
    );

  findByGoal = async (goalId: string, from: string, to: string) =>
    this.where(
      (row) => row.goalId === goalId && row.day >= from && row.day <= to,
    );

  findLastOfPolis = async (polisId: string) =>
    this.where((row) => row.polisId === polisId && !row.goalId)
      .toSorted((a, b) => a.to - b.to)
      .at(-1);
}
