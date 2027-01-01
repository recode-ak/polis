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
  placeIdOf,
  type ReportsModuleDef,
  type SummaryWindow,
  type Week,
  type WeekSummaryAr,
  weekPeriod,
} from '@polis/domain/reports';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import { knownWeek } from '../../company-week/known-week';
import { type Ask, readEntries } from '../../day-summary/day-entries';
import { companyOf } from '../../day-summary/day-places';
import { peopleOfDeeds } from '../../day-summary/deeds-view';
import type { Names } from '../../day-summary/place-view';
import {
  type Gathered,
  peopleNames,
  type StandingNow,
  standingAround,
} from '../../day-summary/standing-now';
import {
  byDay as bySummaryDay,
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
import { summaryOfDay } from '../../week-summary/summary-of-day';
import { Carried, type Happened } from '../carried';
import { CompanyNow } from '../company-now';
import {
  gatheredWeek,
  gatheredWeeksIn,
  type PlaceWeek,
  sentWeeksIn,
} from '../place-weeks';
import { blockersView, isTold, rowsStory, storyView } from '../week-stories';

type Input = ParsedInputOf<typeof ListWeeksUcDef>;
/** Когда дело было: пустые недели — только в эти дни. */
type Lifetime = { readonly from: string; readonly to: string | undefined };
type Fetched = {
  readonly timeZone: string;
  readonly inside: Inside;
  readonly weeks: readonly AwaitedWeek[];
  /** Отчёты всех мест внутри. */
  readonly told: readonly PlaceWeek[];
  /** Собранные недели мест внутри и последняя до них: из неё — помехи. */
  readonly gathered: readonly WeekSummaryAr[];
  readonly summaries: readonly DaySummaryAr[];
  readonly missed: StandingNow['missed'];
  readonly entries: readonly BareEntry[];
  /** Что было между прежним отчётом с живой помехой и этими неделями. */
  readonly before: readonly Happened[];
  readonly carried: Carried;
  readonly isMarked: (place: PlaceRef) => boolean;
  readonly names: Names;
  /** Есть — место сложено из дел, и неделя эта среди новых. */
  readonly company: CompanyNow | undefined;
  /** Промежуток недели компании, сложенной из дел; прежняя — ничего. */
  readonly windowOf: (week: AwaitedWeek) => SummaryWindow | undefined;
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

    const { personId } = input;
    const sent = await sentWeeksIn(this.resolve, inside, span);
    const summaries = personId ? [] : await this.summaries(inside, span);
    const gathered = personId
      ? []
      : await gatheredWeeksIn(this.resolve, inside, span);
    const isOwn = ownIn(inside);
    const own = gathered.filter(({ place }) => isOwn(place));
    const standing = standingAround(world, [...summaries, ...own]);
    const [since = span.from] = [
      ...[span.from, ...own.map((week) => week.details().from)],
    ].toSorted();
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
        // А неделя цели, что пришла из другой компании, бывает и раньше.
        days: { from: daysAfter(since, -1), to: daysAfter(span.to, 1) },
        moments: around(since, span.to),
        timeZone,
      },
    );
    if (!read.ok) return read;
    const holds = holderOf(inside);
    const entries = read.value.filter(
      (entry) => holds(entry) && (!personId || entry.personId === personId),
    );

    const people = await peopleNames(ask, [
      ...sent.flatMap((one) => one.personId ?? []),
      ...own.flatMap((one) => peopleOfDeeds(one.details().deeds ?? {})),
      ...summaries.flatMap(peopleOf),
      ...(input.entries ? entries.flatMap(peopleIn) : []),
    ]);
    if (!people.ok) return people;
    const marks = await this.resolve.reportingMarkRepo.findAll();
    const nearest = new NearestMark(world.polises, world.deals, marks);
    const isMarked = (place: PlaceRef) => nearest.of(place) !== undefined;
    const missed = standing.missedFrom(read.value);
    const enteredOf = await this.enteredIn(own);
    const earlier = personId ? [] : await this.earlier(inside, span.from);
    const carried = new Carried({
      ...{ inside, isMarked, closedOn: closedOn(inside, timeZone) },
      places: hasRows(inside) ? placesIn(inside) : undefined,
    });
    // У компании из дел помеха видна строкой: прежнюю рядом не несём.
    const isOfDeeds = (one: AwaitedWeek) =>
      hasRows(inside) && !one.gatherAt && week.isOfDeeds(one);
    const [first] = weeks;
    const gap =
      first && !isOfDeeds(first)
        ? carried.gapBefore(first, earlier)
        : undefined;
    const before = gap
      ? await this.happenedIn(ask, inside, gap, timeZone)
      : ok([]);
    if (!before.ok) return before;
    const told = [
      ...sent,
      ...gathered.map((week) => {
        if (!isOwn(week.place)) return gatheredWeek(week, undefined);
        const { place, period } = week;
        const entered = week.entered ?? enteredOf(week);
        const about: Gathered = {
          ...{ place, period },
          missed: (records, tree, at) =>
            week.missed(records, entered, tree, at),
        };
        return gatheredWeek(week, missed(about).length);
      }),
    ];
    const fresh = personId ? [] : weeks.filter(isOfDeeds);
    const companyNow =
      fresh.length > 0
        ? await CompanyNow.read(
            (def, about) => this.call(def, about, caller, trace),
            { inside, places: placesIn(inside), marks: nearest, entries },
            fresh.flatMap((one) => weeksOf(one, told)),
          )
        : ok(undefined);
    if (!companyNow.ok) return companyNow;
    const windowOf = (one: AwaitedWeek): SummaryWindow | undefined => {
      if (!fresh.includes(one)) return undefined;
      const same = gathered.find((known) => {
        return known.isOfDeeds && known.to === one.to;
      });
      const days = summaries.map(({ day, period }) => ({ day, ...period }));
      return { ...day, ...(same?.period ?? weekPeriod(one, days, day)) };
    };
    return ok<Fetched>({
      ...{ timeZone, inside, weeks, summaries, entries, missed, told },
      ...{ company: companyNow.value, windowOf },
      gathered: [...earlier, ...gathered],
      ...{ isMarked, carried, before: before.value },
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

  /** Записи и присланное за дни, о которых не спрашивали: были ли дела. */
  private async happenedIn(
    ask: Ask,
    inside: Inside,
    { from, to, whose }: NonNullable<ReturnType<Carried['gapBefore']>>,
    timeZone: string,
  ) {
    const { reportRepo } = this.resolve;
    const span = { days: { from, to }, moments: around(from, to), timeZone };
    const read = await readEntries({ ask, reportRepo }, whose, span);
    if (!read.ok) return read;
    const sent = await sentWeeksIn(this.resolve, inside, { from, to });
    return ok<Happened[]>([
      ...read.value.filter(holderOf(inside)),
      ...sent.map(lastDayOf),
    ]);
  }

  /** Последние собранные недели мест внутри до этого дня. */
  private earlier(inside: Inside, before: string): Promise<WeekSummaryAr[]> {
    const { polisIds, goalIds } = whoseInside(inside);
    const own = inside.goal ? [] : [inside.polis.polisId];
    return this.resolve.weekSummaryRepo.findLatest(
      ...[[...new Set([...own, ...polisIds])], goalIds, before],
    );
  }

  /** Какие записи вошли в прежнюю неделю: их помнят итоги её дней. */
  private async enteredIn(weeks: readonly WeekSummaryAr[]) {
    const ids = weeks.flatMap(({ days }) => days);
    const days = await this.resolve.daySummaryRepo.findByIds(ids);
    const byId = new Map(
      days.map((day) => [day.uuid, day.composed().entered] as const),
    );
    return (week: WeekSummaryAr) =>
      week.days.flatMap((id) => byId.get(id) ?? []);
  }

  protected async execute(input: Input, fetched: Fetched) {
    const { timeZone, weeks, entries, summaries } = fetched;
    const entriesOn = Map.groupBy(entries.toSorted(byDay), ({ day }) => day);
    const summariesOn = Map.groupBy(summaries, ({ day }) => day);
    const life = lifetimeOf(fetched.inside, timeZone);
    const carriedInto = fetched.carried.into(fetched.gathered, [
      ...[...fetched.before, ...entries],
      // Тихая неделя — не дело.
      ...fetched.told.filter(({ quiet }) => !quiet).map(lastDayOf),
    ]);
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
        // Не обработана — помеху ещё могут назвать снова.
        const isDone =
          !week.gatherAt && !input.personId && !fetched.windowOf(week);
        const carried = isDone ? carriedInto(week) : [];
        return [
          {
            ...{ from: week.from, to: week.to, gatherAt: week.gatherAt },
            reports,
            pending: isPending(about, fetched) || undefined,
            days,
            ...(carried.length > 0 && {
              carried: blockersView(carried, fetched.names),
            }),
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
  for (let date = from; date <= last; ) {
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
  const isOwn = ownIn(inside);
  return weeksOf(week, told).filter(
    (one) => isOwn(one) && (!input.personId || one.personId === input.personId),
  );
}

/** Само ли это место; проект, который был целью, — он же. */
function ownIn({ own, polis }: Inside) {
  const goalIds = new Set(own.map(({ projectId }) => projectId));
  return ({ polisId, goalId }: PlaceRef): boolean =>
    goalId ? goalIds.has(goalId) : polisId === polis.polisId;
}

/** Неделя отчёта — та, где его последний день. */
const weeksOf = ({ from, to }: AwaitedWeek, told: readonly PlaceWeek[]) =>
  told.filter((one) => one.to >= from && one.to <= to);

function reportsOf(about: About, fetched: Fetched) {
  const { inside, told, names, company } = fetched;
  const { input, week, summariesOn } = about;
  const own = ownWeeks(about, fetched).map((one) => storyView(one, names));
  if (!hasRows(inside) || week.gatherAt || input.personId) return own;
  const { from, to } = week;
  const weeks = weeksOf(week, told);
  const all = { entries: entriesIn(about), inside: placesIn(inside) };
  const window = fetched.windowOf(week);
  const rows = rowsStory(
    { place: placeOf(inside), from, to },
    company && window
      ? {
          ...all,
          weeks: weeks
            .filter((one) => company.hasRow(one, window))
            .map((one) => company.withState(one, window)),
          desk: company.deskOf(window, weeks),
        }
      : {
          ...all,
          weeks,
          days: daysBetween(week)
            .flatMap((day) => summariesOn.get(day) ?? [])
            .map(summaryOfDay),
        },
    names,
  );
  return rows ? [...own, rows] : own;
}

const entriesIn = ({ week, entriesOn }: About): BareEntry[] =>
  daysBetween(week).flatMap((day) => entriesOn.get(day) ?? []);

const placesIn = ({ polises, world }: Inside) =>
  new InsidePlaces(polises, world.deals);

/** Отчёт — тоже дело: пришёлся он на свой последний день. */
const lastDayOf = ({ polisId, goalId, to }: PlaceWeek): Happened => ({
  ...{ polisId, goalId, day: to },
});

/** Ждать ли отчёта polis: наполовину строки не показываем. */
function isPending(about: About, fetched: Fetched): boolean {
  if (!about.week.gatherAt || about.input.personId) return false;
  if (hasRows(fetched.inside)) return true;
  return (
    !fetched.isMarked(placeOf(fetched.inside)) &&
    !ownWeeks(about, fetched).some(isTold)
  );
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
          ...(isCompany &&
            !summary.place.goalId && {
              week: endingWeekOf(polis.polisId, week, day),
            }),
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
  const dayOf = dayIn(timeZone);
  const begun = own.flatMap(({ since }) => (since ? [dayOf(since)] : []));
  if (!goal) begun.push(dayAt(polis.since, timeZone));
  const end = goal ? goal.until : polis.closed;
  return { from: begun.toSorted()[0] ?? '', to: end && dayOf(end) };
}

type Act = { at: number; happened?: { day: string } | undefined };
const dayIn = (timeZone: string) => (act: Act) =>
  act.happened?.day ?? dayAt(act.at, timeZone);

/** Каким днём закрыли цель или полис; открыты — ничего. */
function closedOn({ world }: Inside, timeZone: string) {
  const until = new Map<string, Act | undefined>([
    ...world.deals.map(({ projectId, until }) => [projectId, until] as const),
    ...world.polises.map(({ polisId, closed }) => [polisId, closed] as const),
  ]);
  return (place: PlaceRef) => {
    const act = until.get(placeIdOf(place));
    return act && dayIn(timeZone)(act);
  };
}
