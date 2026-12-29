import { WeekReportAr, WeekReportArDef } from '@polis/domain/reports';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { WeekReportRepo } from './week-report.repo';

type Row = StateOf<typeof WeekReportArDef>;

/** Фейк порта `WeekReportRepo`; выборки сверяет тест настоящего хранилища. */
export class WeekReportRepoFake
  extends MemoryRepo<WeekReportAr, Row>
  implements WeekReportRepo
{
  constructor() {
    super(WeekReportArDef, WeekReportAr.restore);
  }

  findById = async (uuid: string) => this.restored(uuid);

  findByPolises = async (
    polisIds: readonly string[],
    from: string,
    to: string,
  ) => this.within(({ polisId }) => polisIds.includes(polisId), from, to);

  findByGoals = async (goalIds: readonly string[], from: string, to: string) =>
    this.within(
      ({ goalId }) => goalId !== undefined && goalIds.includes(goalId),
      from,
      to,
    );

  private within(
    own: (row: Row) => boolean,
    from: string,
    to: string,
  ): WeekReportAr[] {
    return this.where((row) => own(row) && row.to >= from && row.to <= to)
      .toSorted((a, b) => a.at - b.at)
      .toSorted((a, b) => a.to.localeCompare(b.to));
  }
}
