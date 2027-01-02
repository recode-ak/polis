import type {
  ComposedSummary,
  SummaryWords,
} from '../day-summary/day-summary.state';
import { rankedBlockers } from '../day-summary/summary-blockers';
import type { PlaceRef } from '../day-summary/summary-place';
import type { WeekBlocker } from './week-summary.state';

/** Собранный итог дня: место, за какой день и чем кончился. */
export type SummaryOfDay = PlaceRef &
  Pick<SummaryWords, 'blockers'> &
  Pick<ComposedSummary, 'made' | 'entered'> & {
    readonly id: string;
    readonly day: string;
    /** Конец промежутка: по нему итоги идут по порядку. */
    readonly to: number;
  };

/**
 * Помехи прежней недели — из итогов дней, дословно, в порядке показа. Сказанное
 * слово в слово о том же — одно, с последним днём. «Возможно, снята» — только
 * та, что помечена уже в итоге дня: записали в той же теме позже без неё — ещё
 * не сняли.
 */
export const weekBlockers = (days: readonly SummaryOfDay[]): WeekBlocker[] =>
  rankedBlockers(
    days.flatMap(({ day, blockers }) =>
      blockers.map(({ maybeCleared: entry, ...blocker }): WeekBlocker => {
        return { ...blocker, day, maybeCleared: entry && { day, entry } };
      }),
    ),
  );
