import { PolisErrors } from '@polis/domain/polis/contract';
import {
  type AwaitedWeek,
  type DaySummaryAr,
  dayAt,
  daysAfter,
  InsidePlaces,
  ListWeeksUcDef,
  NearestMark,
  type PlaceRef,
  type ReportsModuleDef,
  type Week,
} from '@polis/domain/reports';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import { knownWeek } from '../../company-week/known-week';
import { type Ask, readEntries } from '../../day-summary/day-entries';
import { companyOf } from '../../day-summary/day-places';
import {
  peopleNames,
  type StandingNow,
  standingAround,
} from '../../day-summary/standing-now';
import {
  byDay as bySummaryDay,
  type Names,
  peopleOf,
  summaryView,
} from '../../day-summary/summary-view';
import {
  holderOf,
  type Inside,
  insideOf,
  namesOf,
  whoseInside,
} from '../../report/place-inside';
import {
  around,
  type BareEntry,
  byDay,
  entryView,
  peopleIn,
} from '../../report/report-entries';
import type { ReportsDeps } from '../../reports.module';
import { endingWeekOf } from '../../week-summary/ending-week';
import { type PlaceWeek, placeWeeksIn } from '../place-weeks';
import { isTold, rowsStory, storyView } from '../week-stories';

type Input = ParsedInputOf<typeof ListWeeksUcDef>;
/** Когда дело было: пустые недели — только в эти дни. */
type Lifetime = { readonly from: string; readonly to: string | undefined };
type Fetched = {
  readonly timeZone: string;
  readonly inside: Inside;
  readonly weeks: readonly AwaitedWeek[];
  /** Отчёты всех мест внутри. */
  readonly told: readonly PlaceWeek[];
  readonly summaries: readonly DaySummaryAr[];
  readonly missed: StandingNow['missed'];
  readonly entries: readonly BareEntry[];
  readonly isMarked: boolean;
  readonly names: Names;
};

export class ListWeeksUc extends UseCaseFromDef<
  typeof ListWeeksUcDef,
  ReportsDeps,
  unknown,
  Identified,
  Fetched
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(ListWeeksUcDef, deps, module);
  }

  /** Что внутри, видно только по ответам соседей. */
  protected async load() {
    return ok({});
  }

  protected override async fetch(
    input: Input,
    _loaded: unknown,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const ask: Ask = (def, about) => this.call(def, about, caller, trace);
    const found = await insideOf(ask, input);
    if (!found.ok) return found;
    const inside = found.value;
    const { polis, world } = inside;
    const company = companyOf(polis.polisId, world.polises);
    if (!company) {
      return PolisErrors.NOT_FOUND.err({ polisId: polis.polisId });
    }
    const now = this.now();
    const known = await knownWeek(this.resolve, company.polisId, now);
    if (!known.ok) return known;
    const { week, day } = known.value;
    const { timeZone } = day;
    const weeks = weeksIn(input, dayAt(now, timeZone), (date) =>
      week.gatheringOf(date, now, day),
    );
    const span = {
      from: weeks.at(0)?.from ?? input.from,
      to: weeks.at(-1)?.to ?? input.to,
    };

    const told = await placeWeeksIn(this.resolve, inside, span);
    const summaries = input.personId ? [] : await this.summaries(inside, span);
    const standing = standingAround(world, summaries);
    const whose = whoseInside(inside);
    const read = await readEntries(
      { ask, reportRepo: this.resolve.reportRepo },
      {
        polisIds: [...new Set([...whose.polisIds, ...standing.polisIds])],
        goalIds: whose.goalIds,
        deals: [...new Set([...whose.deals, ...standing.deals])],
      },
      {
        // Промежуток итога шире своего дня: он кончается наутро.
        days: { from: daysAfter(span.from, -1), to: daysAfter(span.to, 1) },
        moments: around(span.from, span.to),
        timeZone,
      },
    );
    if (!read.ok) return read;
    const holds = holderOf(inside);
    const { personId } = input;
    const entries = read.value.filter(
      (entry) => holds(entry) && (!personId || entry.personId === personId),
    );

    const people = await peopleNames(ask, [
      ...told.flatMap((one) => one.personId ?? []),
      ...summaries.flatMap(peopleOf),
      ...(input.entries ? entries.flatMap(peopleIn) : []),
    ]);
    if (!people.ok) return people;
    const marks = await this.resolve.reportingMarkRepo.findAll();
    const nearest = new NearestMark(world.polises, world.deals, marks);
    return ok<Fetched>({
      ...{ timeZone, inside, weeks, told, summaries, entries },
      missed: standing.missedFrom(read.value),
      isMarked: nearest.of(placeOf(inside)) !== undefined,
      names: { places: namesOf(world), names: people.value.names },
    });
  }

  /** Итоги самого места, и те, что были, пока проект был целью. */
  private async summaries(
    { goal, own, polis }: Inside,
    { from, to }: { readonly from: string; readonly to: string },
  ): Promise<DaySummaryAr[]> {
    const { daySummaryRepo } = this.resolve;
    const ofPolis = goal
      ? []
      : await daySummaryRepo.findByPolis(polis.polisId, from, to);
    const ofGoals = await Promise.all(
      own.map(({ projectId }) =>
        daySummaryRepo.findByGoal(projectId, from, to),
      ),
    );
    return [
      ...ofPolis.filter(({ place }) => !place.goalId),
      ...ofGoals.flat(),
    ].toSorted(bySummaryDay);
  }

  protected async execute(input: Input, fetched: Fetched) {
    const { timeZone, weeks, entries, summaries } = fetched;
    const entriesOn = Map.groupBy(entries.toSorted(byDay), ({ day }) => day);
    const summariesOn = Map.groupBy(summaries, ({ day }) => day);
    const life = lifetimeOf(fetched.inside, timeZone);
    return ok({
      weeks: weeks.flatMap((week): Week[] => {
        const about = { input, week, entriesOn, summariesOn };
        const reports = reportsOf(about, fetched);
        const days = daysOf(about, fetched);
        const isLived =
          !input.personId &&
          week.to >= life.from &&
          (!life.to || week.from <= life.to);
        if (!isLived && reports.length === 0 && days.length === 0) return [];
        return [
          {
            ...{ from: week.from, to: week.to, gatherAt: week.gatherAt },
            reports,
            pending: isPending(about, fetched) || undefined,
            days,
          },
        ];
      }),
      timeZone,
    });
  }
}

type About = {
  readonly input: Input;
  readonly week: AwaitedWeek;
  readonly entriesOn: ReadonlyMap<string, readonly BareEntry[]>;
  readonly summariesOn: ReadonlyMap<string, readonly DaySummaryAr[]>;
};

const placeOf = ({ goal, polis: { polisId } }: Inside): PlaceRef => ({
  polisId,
  goalId: goal?.projectId,
});

/** Свои слова polis пишет только о проекте и цели; выше — строки. */
const hasRows = ({ goal, polis }: Inside): boolean =>
  !goal && polis.kind !== 'project';

/** Недели, которые задевают эти дни, целиком; позже нынешней — нет. */
function weeksIn(
  { from, to }: Input,
  today: string,
  weekOf: (date: string) => AwaitedWeek,
): AwaitedWeek[] {
  const last = to < today ? to : weekOf(today).to;
  const weeks: AwaitedWeek[] = [];
  for (let date = from; date <= last && date <= to; ) {
    const week = weekOf(date);
    weeks.push(week);
    date = daysAfter(week.to, 1);
  }
  return weeks;
}

const daysBetween = ({ from, to }: AwaitedWeek): string[] => {
  const days: string[] = [];
  for (let day = from; day <= to; day = daysAfter(day, 1)) days.push(day);
  return days;
};

/** Отчёты самого места за эту неделю; о проекте — и те, что о прежней цели. */
function ownWeeks({ input, week }: About, { told, inside }: Fetched) {
  const { goal, own, polis } = inside;
  const goalIds = new Set(own.map(({ projectId }) => projectId));
  return weeksOf(week, told).filter(
    ({ polisId, goalId, personId }) =>
      (goalId ? goalIds.has(goalId) : !goal && polisId === polis.polisId) &&
      (!input.personId || personId === input.personId),
  );
}

/** Неделя отчёта — та, где его последний день. */
const weeksOf = ({ from, to }: AwaitedWeek, told: readonly PlaceWeek[]) =>
  told.filter((one) => one.to >= from && one.to <= to);

function reportsOf(about: About, fetched: Fetched) {
  const { inside, told, names } = fetched;
  const { input, week, entriesOn } = about;
  const own = ownWeeks(about, fetched).map((one) => storyView(one, names));
  if (!hasRows(inside) || week.gatherAt || input.personId) return own;
  const { from, to } = week;
  const rows = rowsStory(
    { place: placeOf(inside), from, to },
    {
      weeks: weeksOf(week, told),
      entries: daysBetween(week).flatMap((day) => entriesOn.get(day) ?? []),
      inside: new InsidePlaces(inside.polises, inside.world.deals),
    },
    names,
  );
  return rows ? [...own, rows] : own;
}

/** Ждать ли отчёта polis: наполовину строки не показываем. */
function isPending(about: About, fetched: Fetched): boolean {
  if (!about.week.gatherAt || about.input.personId) return false;
  if (hasRows(fetched.inside)) return true;
  return !fetched.isMarked && !ownWeeks(about, fetched).some(isTold);
}

function daysOf(
  { input, week, entriesOn, summariesOn }: About,
  { missed, names, inside: { goal, polis } }: Fetched,
): Week['days'] {
  const isCompany = !goal && polis.kind === 'company';
  return daysBetween(week).flatMap((day) => {
    const entries = entriesOn.get(day) ?? [];
    const summaries = summariesOn.get(day) ?? [];
    if (entries.length === 0 && summaries.length === 0) return [];
    return [
      {
        day,
        summaries: summaries.map((summary) => ({
          ...summaryView(summary, names, missed(summary).length),
          ...(isCompany && { week: endingWeekOf(polis.polisId, week, day) }),
        })),
        count: entries.length,
        ...(input.entries && {
          entries: entries.map((entry) =>
            entryView(entry, names.names, names.places),
          ),
        }),
      },
    ];
  });
}

/** Со дня, когда дело завели, до закрытия; перенесли — по названным дням. */
function lifetimeOf({ goal, own, polis }: Inside, timeZone: string): Lifetime {
  const dayOf = (act: { at: number; happened?: { day: string } | undefined }) =>
    act.happened?.day ?? dayAt(act.at, timeZone);
  const begun = own.flatMap(({ since }) => (since ? [dayOf(since)] : []));
  if (!goal) begun.push(dayAt(polis.since, timeZone));
  const end = goal ? goal.until : polis.closed;
  return { from: begun.toSorted()[0] ?? '', to: end && dayOf(end) };
}
