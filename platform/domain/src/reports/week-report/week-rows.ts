import { type PlaceRef, placeIdOf } from '../day-summary/summary-place';
import { lineOf, wholeOf } from '../day-summary/summary-text';
import type { DealState, PlaceDeeds } from '../deeds/deeds.state';
import { stepsOfRows } from '../deeds/steps';

type InsidePolis = {
  readonly polisId: string;
  readonly parentId?: string | undefined;
};
/** Дело; `polisId` — кто им управляет, `goalId` — внешняя цель. */
type InsideDeal = {
  readonly projectId: string;
  readonly polisId: string;
  readonly goalId?: string | undefined;
  readonly ownPolisId?: string | undefined;
};
/** Место и всё над ним, ближнее первым, до самого полиса и без него. */
export type Line = readonly PlaceRef[];

/**
 * Что над чем стоит внутри полиса. Запись помнит полис, где её сделали, а цель с
 * тех пор могла уйти или стать проектом. Полисы — он сам, первым, и всё внутри;
 * дела нужны и те, что ушли.
 */
export class InsidePlaces {
  private readonly top: string | undefined;
  private readonly polises: ReadonlyMap<string, InsidePolis>;
  private readonly deals: ReadonlyMap<string, InsideDeal>;

  constructor(polises: readonly InsidePolis[], deals: readonly InsideDeal[]) {
    this.top = polises[0]?.polisId;
    this.polises = new Map(polises.map((polis) => [polis.polisId, polis]));
    this.deals = new Map(deals.map((deal) => [deal.projectId, deal]));
  }

  /** Где стояло, когда записали; не внутри — ничего. */
  lineOf({ polisId, goalId }: PlaceRef): Line | undefined {
    const deal = goalId ? this.deals.get(goalId) : undefined;
    const own = deal?.ownPolisId;
    if (own && this.polises.has(own)) return this.upFrom(own);
    if (!goalId) return this.upFrom(polisId);
    const above = this.lineOf({ polisId, goalId: deal?.goalId });
    return above && [{ polisId, goalId }, ...above];
  }

  /** То же; записали снаружи, а цель теперь внутри — где она сейчас. */
  lineNow(ref: PlaceRef): Line | undefined {
    const line = this.lineOf(ref);
    if (line || !ref.goalId) return line;
    return this.lineOf({ ...ref, polisId: this.managing(ref.goalId) });
  }

  /** Кто управляет самой внешней: закрытая вложенная с ней не переходит. */
  private managing(goalId: string): string {
    const deal = this.deals.get(goalId);
    return deal?.goalId ? this.managing(deal.goalId) : (deal?.polisId ?? '');
  }

  private upFrom(polisId: string): Line | undefined {
    if (polisId === this.top) return [];
    const polis = this.polises.get(polisId);
    const above = polis?.parentId && this.upFrom(polis.parentId);
    return above ? [{ polisId }, ...above] : undefined;
  }
}

/** Сколько строк показываем; остальные — числом. */
const MAX_ROWS = 30;
const MAX_BRIEF = 200;

/** Что строке нужно от отчёта места. */
type RowWeek = PlaceRef & {
  readonly standing?: { readonly due?: string | undefined } | undefined;
  readonly blockers?:
    | readonly { readonly maybeCleared?: unknown }[]
    | undefined;
  /** Собран из дел; нет — словами. */
  readonly deeds?: PlaceDeeds | undefined;
  /** На чём стояла цель, о которой рассказало приложение. */
  readonly state?: DealState | undefined;
};

const compare = (a: string, b: string) => Number(a > b) - Number(a < b);
/** Без срока — после любого срока. */
const NO_DUE = '~';

const stateOf = ({ deeds, state }: RowWeek) => deeds?.state ?? state;
const isLive = ({ deeds, blockers }: RowWeek): boolean =>
  deeds
    ? deeds.blockers !== undefined
    : (blockers?.some((one) => !one.maybeCleared) ?? false);

/** Место и всё над ним до своего полиса включительно. */
const untilPolis = (line: Line): Line => {
  const polis = line.findIndex(({ goalId }) => !goalId);
  return polis < 0 ? line : line.slice(0, polis + 1);
};

/**
 * Строки компании или подразделения: самые верхние места внутри, о которых есть
 * отчёт. В неделе из дел, `isOfDeeds`, отчёт, и присланный, говорит об одном своём
 * полисе: проект внутри — своей строкой; в прежней — обо всём внутри. `weeks` —
 * только общие и не стёртые; об одном месте их несколько — берём первый. `isUnder` — стоит ли запись под какой-нибудь
 * строкой, и под той, что не поместилась; `steps` — счёт целей по всем.
 */
export function weekRows<W extends RowWeek>(
  weeks: readonly W[],
  places: InsidePlaces,
  nameOf: (place: PlaceRef) => string,
  isOfDeeds: boolean,
) {
  /** О чём из того, что над местом, отчёт сказал бы и о нём. */
  const coverOf = (line: Line): Line => (isOfDeeds ? untilPolis(line) : line);
  const told = new Map<string, { readonly line: Line; readonly week: W }>();
  for (const week of weeks) {
    const line = places.lineOf(week);
    const [place] = line ?? [];
    if (line && place && !told.has(placeIdOf(place))) {
      told.set(placeIdOf(place), { line, week });
    }
  }
  const rows = [...told.values()]
    .flatMap(({ line, week }) => {
      const [place] = line;
      const [, ...above] = coverOf(line);
      const isHidden = above.some((one) => told.has(placeIdOf(one)));
      if (!place || isHidden) return [];
      const due = week.standing?.due ?? NO_DUE;
      return [{ row: { place, week }, due, name: nameOf(place) }];
    })
    .toSorted(
      (a, b) =>
        Number(stateOf(a.row.week)?.earlier ?? false) -
          Number(stateOf(b.row.week)?.earlier ?? false) ||
        Number(isLive(b.row.week)) - Number(isLive(a.row.week)) ||
        compare(a.due, b.due) ||
        a.name.localeCompare(b.name, 'ru') ||
        compare(placeIdOf(a.row.place), placeIdOf(b.row.place)),
    )
    .map(({ row }) => row);
  // Не по отчётам: цель с отчётом внутри строки могла уйти, и там её не видно.
  const shown = new Set(rows.map(({ place }) => placeIdOf(place)));
  return {
    rows: rows.slice(0, MAX_ROWS),
    more: Math.max(0, rows.length - MAX_ROWS),
    steps: stepsOfRows(
      rows.map(({ week }) => ({ ...week.deeds, state: stateOf(week) })),
    ),
    isUnder: (line: Line = []): boolean =>
      coverOf(line).some((place) => shown.has(placeIdOf(place))),
  };
}

/** Начало отчёта: целыми предложениями, у перечня — первая строка. */
export const briefOf = ({
  text,
  made,
}: {
  readonly text: string;
  readonly made: string;
}): string =>
  made === 'list'
    ? lineOf(text.split('\n')[0] ?? '', MAX_BRIEF)
    : wholeOf(text, MAX_BRIEF);
