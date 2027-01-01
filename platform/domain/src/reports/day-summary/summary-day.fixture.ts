import type { DeedsStand } from '../deeds/deeds.fixture';
import type { DaySummaryState } from './day-summary.state';
import { composeDay } from './summary-day';
import { type DayRecord, type PlaceRef, placeIdOf } from './summary-place';

export const PAY: PlaceRef = { polisId: 'site', goalId: 'pay' };
export const REFUND: PlaceRef = { polisId: 'site', goalId: 'refund' };

/** Человек работал с агентом. */
export const work = (
  id: string,
  { polisId, goalId }: PlaceRef,
  at: number,
  said: Partial<DayRecord> & { readonly text: string },
): DayRecord => ({ ...{ id, kind: 'work', polisId, goalId, at }, ...said });

/** Складывает день, как задание, только без хранилища: место → итог. */
export const compose = (stand: DeedsStand) =>
  new Map(
    composeDay(stand.standing()).map(({ place, summary }) => [
      placeIdOf(place),
      summary,
    ]),
  );

/** Тексты вошедших записей, по алфавиту. */
export function enteredOf(
  stand: DeedsStand,
  summary: Pick<DaySummaryState, 'entered'> | undefined,
): (string | undefined)[] | undefined {
  const { records } = stand.standing();
  const texts = new Map(records.map(({ id, text }) => [id, text]));
  return summary?.entered.map(({ id }) => texts.get(id)).toSorted();
}
