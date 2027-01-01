import type { EntryRef } from '../day-summary/day-summary.state';
import { PAY, REFUND } from '../day-summary/summary-day.fixture';
import type { Place } from '../day-summary/summary-place';
import type { SummaryOfDay } from './week-blockers';

export { PAY, REFUND };

/** Понедельник–воскресенье, 11–17 января 2027. */
const DAYS = Array.from({ length: 7 }, (_, i) => `2027-01-${11 + i}`);
/** Полдень этого дня недели, 1 — понедельник, UTC. */
const noon = (weekday: number) => Date.UTC(2027, 0, 10 + weekday, 12);

const entry = (id: string): EntryRef => ({ kind: 'work', id });

type Blocked = Pick<SummaryOfDay['blockers'][number], 'text'> &
  Partial<SummaryOfDay['blockers'][number]>;

/** Итог дня места; `entered` — номера записей, вошедших в него. */
export function dayOf(
  { polisId, goalId }: Place,
  weekday: number,
  text: string,
  {
    blockers = [],
    entered = [`${goalId ?? polisId}-${weekday}`],
    made = 'model',
  }: {
    readonly blockers?: readonly Blocked[];
    readonly entered?: readonly string[];
    readonly made?: SummaryOfDay['made'];
  } = {},
): SummaryOfDay {
  return {
    ...{ id: `${goalId ?? polisId}/${weekday}`, polisId, goalId, made, text },
    ...{ day: DAYS[weekday - 1] ?? '', to: noon(weekday + 1) },
    entered: entered.map(entry),
    blockers: blockers.map((b) => ({
      ...{ polisId, goalId, at: noon(weekday) },
      ...b,
    })),
  };
}
