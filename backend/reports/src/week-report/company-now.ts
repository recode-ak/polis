import {
  ListDealStepsUcDef,
  ListDealTasksUcDef,
} from '@polis/domain/projects/contract';
import {
  type DealSteps,
  type DealTask,
  type InsidePlaces,
  momentOfReport,
  type NearestMark,
  namedStateAt,
  type PlaceDeeds,
  type PlaceRef,
  placeDeeds,
  type SummaryWindow,
} from '@polis/domain/reports';
import { ok } from 'dmg-core';
import type { Ask, DealNeighbours } from '../day-summary/day-entries';
import { type Polis, placesOf, recordsOf } from '../day-summary/day-places';
import type { Inside } from '../report/place-inside';
import type { BareEntry } from '../report/report-entries';
import type { PlaceWeek } from './place-weeks';
import { isTold } from './week-stories';

type Known = {
  readonly inside: Inside;
  readonly places: InsidePlaces;
  readonly marks: NearestMark;
  /** Записи всех недель ответа и дней по краям. */
  readonly entries: readonly BareEntry[];
};

type Fact = {
  readonly at: number;
  readonly happened?: { readonly day: string } | undefined;
};

/** «Текущие» компании за неделю и чьи это записи. */
export type Desk = {
  readonly outside: PlaceDeeds['outside'];
  readonly holds: (entry: BareEntry) => boolean;
  readonly endsAt: number;
  /** Были ли внутри в эту неделю проект или цель. */
  readonly hadDeals: boolean;
};

/** Дело или полис: когда завели и когда закрыли. */
type Life = {
  readonly since?: Fact | undefined;
  readonly until?: Fact | undefined;
};

/** Было ли оно хоть миг этого промежутка. */
const wasThere = (
  { since, until }: Life,
  { from, to, timeZone }: SummaryWindow,
): boolean => {
  const momentOf = ({ at, happened }: Fact) =>
    happened ? momentOfReport(happened.day, at, timeZone) : at;
  return (
    (!since || momentOf(since) < to) && (!until || momentOf(until) >= from)
  );
};

/**
 * Чего в отчётах мест внутри нет, а неделе компании из дел нужно: её «Текущие»
 * и состояние целей, о которых рассказало приложение. Своей записи у компании
 * нет — считаем при чтении, на конец недели.
 */
export class CompanyNow {
  /** Она сама и подразделения, до проектов: их «Текущие» — и её. */
  private readonly desks: readonly Polis[];

  private constructor(
    private readonly known: Known,
    private readonly tasks: readonly DealTask[],
    private readonly deals: ReadonlyMap<string, DealSteps>,
  ) {
    this.desks = desksOf(known.inside);
  }

  /** Соседей спрашиваем раз на ответ; `told` — присланное об этих неделях. */
  static async read(
    ask: Ask<DealNeighbours>,
    known: Known,
    told: readonly PlaceWeek[],
  ) {
    const polisIds = desksOf(known.inside).map(({ polisId }) => polisId);
    const tasks = await ask(ListDealTasksUcDef, { polisIds });
    if (!tasks.ok) return tasks;
    const goalIds = told.flatMap((week) =>
      isTold(week) && !week.deeds ? (week.goalId ?? []) : [],
    );
    const projectIds = [...new Set(goalIds)];
    const deals =
      projectIds.length > 0
        ? await ask(ListDealStepsUcDef, { projectIds })
        : ok([]);
    if (!deals.ok) return deals;
    const byId = new Map(deals.value.map((one) => [one.projectId, one]));
    return ok(new CompanyNow(known, tasks.value, byId));
  }

  /** Помеченное сюда не входит, а рассказанное подразделение говорит само. */
  deskOf(window: SummaryWindow, weeks: readonly PlaceWeek[]): Desk {
    const { inside, places, marks, entries } = this.known;
    const top = inside.polis.polisId;
    const told = new Set(
      weeks.flatMap((week) =>
        isTold(week) && !week.goalId && week.polisId !== top
          ? week.polisId
          : [],
      ),
    );
    // Все — прямо в ней: между ними бывает рассказанное.
    const own = this.desks
      .filter(({ polisId }) => !marks.of({ polisId }) && !told.has(polisId))
      .map((polis) => ({ ...polis, parentId: top }));
    const ids = new Set(own.map(({ polisId }) => polisId));
    const deskAt = (entry: BareEntry) => {
      const line = places.lineNow(entry);
      const at: PlaceRef | undefined = line && (line[0] ?? { polisId: top });
      return at && !at.goalId && ids.has(at.polisId) ? at.polisId : undefined;
    };
    const standing = { places: placesOf(own, []), deals: [] };
    const written = entries.flatMap((entry) => {
      const polisId = deskAt(entry);
      return polisId ? [{ ...entry, polisId, goalId: undefined }] : [];
    });
    const deeds = placeDeeds({
      ...{ ...standing, marks, told: new Map(), window, scope: 'open' },
      tasks: this.tasks,
      records: recordsOf(written, standing, window),
    });
    return {
      outside: deeds.get(top)?.deeds.outside,
      holds: (entry) => deskAt(entry) !== undefined,
      endsAt: window.to,
      hadDeals: this.hadDeals(window),
    };
  }

  /** Проект узнаём и по его делу: у полиса видно лишь, когда его записали. */
  private hadDeals(window: SummaryWindow): boolean {
    const { polises, deals } = this.known.inside;
    const projects = polises.filter(({ kind }) => kind === 'project');
    const ids = new Set(projects.map(({ polisId }) => polisId));
    return [
      ...projects.map(lifeOf),
      ...deals.filter(({ ownPolisId }) => !ownPolisId || ids.has(ownPolisId)),
    ].some((one: Life) => wasThere(one, window));
  }

  /**
   * Есть ли у отчёта своя строка. Нет её у проекта, которого в ту неделю не было,
   * а работали лишь в проектах внутри: строки — у них. Дела нет — судим только
   * по закрытию: завести полис могли раньше, чем записали.
   */
  hasRow({ polisId, deeds }: PlaceWeek, window: SummaryWindow): boolean {
    const isInsideOnly =
      deeds?.projects && !deeds.outside?.count && !deeds.goals;
    if (!isInsideOnly) return true;
    const { polises, deals } = this.known.inside;
    const own = deals.filter(({ ownPolisId }) => ownPolisId === polisId);
    if (own.length > 0) return own.some((one) => wasThere(one, window));
    const closed = polises.find((one) => one.polisId === polisId)?.closed;
    return !closed || closed.at >= window.to;
  }

  /** Присланное о цели — с её состоянием: в строке оно есть и рядом со словами. */
  withState(week: PlaceWeek, window: SummaryWindow): PlaceWeek {
    const deal = this.deals.get(week.goalId ?? '');
    const state =
      deal && !deal.ownPolisId ? namedStateAt(deal, window) : undefined;
    return state ? { ...week, state, current: deal?.current } : week;
  }
}

const lifeOf = ({ since, closed }: Polis): Life => ({
  ...{ since: { at: since }, until: closed },
});

const desksOf = ({ polises: [top, ...polises] }: Inside): Polis[] => {
  const within = (parentId: string): Polis[] =>
    polises
      .filter((one) => one.parentId === parentId && one.kind !== 'project')
      .flatMap((one) => [one, ...within(one.polisId)]);
  return top ? [top, ...within(top.polisId)] : [];
};
