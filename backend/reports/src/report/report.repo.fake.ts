import { ReportAr, ReportArDef } from '@polis/domain/reports';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { ReportRepo } from './report.repo';

type Row = StateOf<typeof ReportArDef>;

/** Фейк порта `ReportRepo`; выборки сверяет тест настоящего хранилища. */
export class ReportRepoFake
  extends MemoryRepo<ReportAr, Row>
  implements ReportRepo
{
  constructor() {
    super(ReportArDef, ReportAr.restore);
  }

  findById = async (uuid: string) => this.restored(uuid);

  findByIds = async (uuids: readonly string[]) =>
    this.where(({ uuid }) => uuids.includes(uuid));

  findByPolis = async (polisId: string, from: string, to: string) =>
    this.within((row) => row.polisId === polisId, from, to);

  findByPolises = async (
    polisIds: readonly string[],
    from: string,
    to: string,
  ) => this.within((row) => polisIds.includes(row.polisId), from, to);

  findByGoal = async (goalId: string, from: string, to: string) =>
    this.within((row) => row.goalId === goalId, from, to);

  findByGoals = async (goalIds: readonly string[], from: string, to: string) =>
    this.within(
      ({ goalId }) => goalId !== undefined && goalIds.includes(goalId),
      from,
      to,
    );

  findByPerson = async (personId: string, from: string, to: string) =>
    this.within((row) => row.personId === personId, from, to);

  private within(
    own: (row: Row) => boolean,
    from: string,
    to: string,
  ): ReportAr[] {
    return this.where((row) => own(row) && row.day >= from && row.day <= to)
      .toSorted((a, b) => a.at - b.at)
      .toSorted((a, b) => a.day.localeCompare(b.day));
  }
}
