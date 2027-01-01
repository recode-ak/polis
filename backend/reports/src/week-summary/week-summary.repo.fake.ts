import { WeekSummaryAr, WeekSummaryArDef } from '@polis/domain/reports';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { WeekSummaryRepo } from './week-summary.repo';

type Row = StateOf<typeof WeekSummaryArDef>;

/** Фейк порта `WeekSummaryRepo`; выборки сверяет тест настоящего хранилища. */
export class WeekSummaryRepoFake
  extends MemoryRepo<WeekSummaryAr, Row>
  implements WeekSummaryRepo
{
  constructor() {
    super(WeekSummaryArDef, WeekSummaryAr.restore);
  }

  findById = async (uuid: string) => this.restored(uuid);

  findByIds = async (uuids: readonly string[]) =>
    this.where(({ uuid }) => uuids.includes(uuid));

  findByPolises = async (
    polisIds: readonly string[],
    from: string,
    to: string,
  ) => this.within(({ polisId }) => polisIds.includes(polisId), from, to);

  findByGoals = async (goalIds: readonly string[], from: string, to: string) =>
    this.within(({ goalId }) => goalIds.includes(goalId ?? ''), from, to);

  findLatest = async (
    polisIds: readonly string[],
    goalIds: readonly string[],
    before: string,
  ) => {
    const own = this.where(({ polisId, goalId }) =>
      goalId ? goalIds.includes(goalId) : polisIds.includes(polisId),
    ).filter(({ to, isQuiet }) => to < before && !isQuiet);
    const byPlace = Map.groupBy(
      own.toSorted((a, b) => a.to.localeCompare(b.to)),
      ({ place }) => place.goalId ?? place.polisId,
    );
    return [...byPlace.values()].flatMap((weeks) => weeks.at(-1) ?? []);
  };

  private within(
    own: (row: Row) => boolean,
    from: string,
    to: string,
  ): WeekSummaryAr[] {
    return this.where((row) => own(row) && row.to >= from && row.to <= to)
      .toSorted((a, b) => a.uuid.localeCompare(b.uuid))
      .toSorted((a, b) => a.to.localeCompare(b.to));
  }
}
