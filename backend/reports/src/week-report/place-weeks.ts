import type {
  PlaceDeeds,
  PlaceRef,
  WeekReportAr,
  WeekStory,
  WeekSummaryAr,
} from '@polis/domain/reports';
import { type Inside, whoseInside } from '../report/place-inside';
import type { WeekSummaryRepo } from '../week-summary/week-summary.repo';
import type { WeekReportRepo } from './week-report.repo';

type Words = NonNullable<WeekStory['words']>;
type Blocker = NonNullable<Words['blockers']>[number];

/** Помеха недели, пока полис и цель — идентификаторами. */
export type PlaceBlocker = Omit<Blocker, 'polis' | 'goal'> & PlaceRef;

/** Отчёт места за неделю, пока полис, цель и человек — идентификаторами. */
export type PlaceWeek = PlaceRef &
  Pick<
    WeekStory,
    | 'id'
    | 'from'
    | 'to'
    | 'made'
    | 'at'
    | 'app'
    | 'standing'
    | 'missed'
    | 'quiet'
  > & {
    readonly personId?: string | undefined;
    /** Есть — собран из дел, и слов нет. */
    readonly deeds?: PlaceDeeds | undefined;
    /** Нет, а дел тоже — приложение стёрло. */
    readonly words?: Pick<Words, 'text' | 'at' | 'previous'> | undefined;
    readonly blockers?: readonly PlaceBlocker[] | undefined;
    readonly moreBlockers?: number | undefined;
    /** На чём стояла цель, о которой прислали: строке компании из дел. */
    readonly state?: PlaceDeeds['state'];
    readonly current?: true | undefined;
  };

type Span = { readonly from: string; readonly to: string };
type Finder<A> = {
  findByPolises(ids: readonly string[], from: string, to: string): Promise<A[]>;
  findByGoals(ids: readonly string[], from: string, to: string): Promise<A[]>;
};

/** Недели полисов и целей внутри, каждая один раз. */
async function weeksInside<A extends { readonly uuid: string }>(
  repo: Finder<A>,
  inside: Inside,
  { from, to }: Span,
): Promise<A[]> {
  const { polisIds, goalIds } = whoseInside(inside);
  const found = [
    ...(await repo.findByPolises(polisIds, from, to)),
    ...(await repo.findByGoals(goalIds, from, to)),
  ];
  return [...new Map(found.map((one) => [one.uuid, one])).values()];
}

/** Собранные недели всех мест внутри, чей последний день среди этих. */
export const gatheredWeeksIn = (
  { weekSummaryRepo }: { readonly weekSummaryRepo: WeekSummaryRepo },
  inside: Inside,
  span: Span,
): Promise<WeekSummaryAr[]> => weeksInside(weekSummaryRepo, inside, span);

/** То же о присланных, поздняя раньше. */
export async function sentWeeksIn(
  { weekReportRepo }: { readonly weekReportRepo: WeekReportRepo },
  inside: Inside,
  span: Span,
): Promise<PlaceWeek[]> {
  const found = await weeksInside(weekReportRepo, inside, span);
  return found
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

/** `missed` — сколько записей недели в отчёт не вошло; о месте внутри — нет. */
export function gatheredWeek(
  week: WeekSummaryAr,
  missed: number | undefined,
): PlaceWeek {
  const { words, ...about } = week.details();
  return {
    ...about,
    ...(words && {
      words: { text: words.text, at: about.at },
      blockers: words.blockers.map(({ at: _at, ...blocker }) => blocker),
      moreBlockers: words.moreBlockers,
    }),
    missed,
  };
}
