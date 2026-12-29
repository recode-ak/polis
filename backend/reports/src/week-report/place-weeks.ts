import type { PlaceRef, WeekReportAr, WeekStory } from '@polis/domain/reports';
import type { Inside } from '../report/place-inside';
import type { WeekReportRepo } from './week-report.repo';

type Words = NonNullable<WeekStory['words']>;
type Blocker = NonNullable<Words['blockers']>[number];

/** Помеха недели, пока полис и цель — идентификаторами. */
export type PlaceBlocker = Omit<Blocker, 'polis' | 'goal'> & PlaceRef;

/** Отчёт места за неделю, пока полис, цель и человек — идентификаторами. */
export type PlaceWeek = PlaceRef &
  Pick<
    WeekStory,
    'id' | 'from' | 'to' | 'made' | 'at' | 'app' | 'standing' | 'missed'
  > & {
    readonly personId?: string | undefined;
    /** Нет — приложение стёрло. */
    readonly words?: Pick<Words, 'text' | 'at' | 'previous'> | undefined;
    readonly blockers?: readonly PlaceBlocker[] | undefined;
    readonly moreBlockers?: number | undefined;
  };

/**
 * Отчёты всех мест внутри, чей последний день среди этих, — в порядке показа:
 * присланные, поздний раньше. Здесь же, следом за ними, встанут собранные: и
 * отчёт места, и строки над ним берут первый.
 */
export async function placeWeeksIn(
  { weekReportRepo }: { readonly weekReportRepo: WeekReportRepo },
  inside: Inside,
  { from, to }: { readonly from: string; readonly to: string },
): Promise<PlaceWeek[]> {
  const polisIds = inside.polises.map(({ polisId }) => polisId);
  const goalIds = inside.deals.map(({ projectId }) => projectId);
  const inPolises = await weekReportRepo.findByPolises(polisIds, from, to);
  const ofGoals = await weekReportRepo.findByGoals(goalIds, from, to);
  const known = new Set(polisIds);
  return [...inPolises, ...ofGoals.filter((week) => !known.has(week.polisId))]
    .toSorted(
      (a, b) =>
        b.at - a.at || Number(a.uuid > b.uuid) - Number(a.uuid < b.uuid),
    )
    .map((week) => sentWeek(week, dueOf(week, inside)));
}

/** Нынешний срок того, о чём прислали; о человеке — не называем. */
function dueOf({ polisId, goalId }: WeekReportAr, { world }: Inside) {
  const deals = world.deals.filter((deal) =>
    goalId ? deal.projectId === goalId : deal.ownPolisId === polisId,
  );
  // Полис менял вид и вернулся — дел у него два, и живёт последнее.
  return (deals.find(({ closed }) => !closed) ?? deals.at(-1))?.due;
}

function sentWeek(week: WeekReportAr, due: string | undefined): PlaceWeek {
  const { reportId: id, personId, ...said } = week.details();
  return {
    ...{ id, made: 'app', personId, ...said },
    standing: due && !personId ? { due } : undefined,
  };
}
