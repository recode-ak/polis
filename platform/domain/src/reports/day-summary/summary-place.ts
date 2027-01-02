import type {
  DaySummaryState,
  EntryRef,
  PersonLine,
} from './day-summary.state';

/** Где это: полис, а названа цель — она. */
export type PlaceRef = {
  readonly polisId: string;
  readonly goalId?: string | undefined;
};

/** О чём итог: цель или полис. */
export type Place = PlaceRef & {
  readonly kind: 'goal' | 'project' | 'department' | 'company';
  readonly name: string;
  /** Что над ним: полис или цель; у вложенной цели — внешняя. */
  readonly parentId?: string | undefined;
  readonly standing?: DaySummaryState['standing'];
  readonly closed?: boolean | undefined;
};

/** Запись дня со словами: отчёт, закрытое поручение или работа с агентом. */
export type DayRecord = EntryRef &
  PlaceRef & {
    readonly at: number;
    readonly personId?: string | undefined;
    /** Записало приложение; без `personId` это общий отчёт, `isGeneral`. */
    readonly app?: string | undefined;
    /** Общий отчёт о цели, которой в этом полисе больше нет: её имя. */
    readonly gone?: string | undefined;
    readonly people?: readonly PersonLine[] | undefined;
    /** Время людей, со слов приложения; о человеке — в сумму не идёт. */
    readonly minutes?: number | undefined;
    readonly topic?: string | undefined;
    readonly text: string;
    readonly blocker?: string | undefined;
  };

/** Готовый итог места; об ушедшей цели — лишь часть дня её прежнего полиса. */
export const isGeneral = ({ app, personId, gone }: DayRecord): boolean =>
  app !== undefined && !personId && gone === undefined;

export const placeIdOf = ({ polisId, goalId }: PlaceRef): string =>
  goalId ?? polisId;

/** Дерево мест одной компании: кто над кем. */
export class PlaceTree {
  private readonly byId: ReadonlyMap<string, Place>;
  private readonly inside: ReadonlyMap<string | undefined, readonly Place[]>;

  constructor(readonly places: readonly Place[]) {
    this.byId = new Map(places.map((place) => [placeIdOf(place), place]));
    this.inside = Map.groupBy(places, ({ parentId }) => parentId);
  }

  /** Ближнее первым. */
  above({ parentId }: Place): Place[] {
    const parent = parentId ? this.byId.get(parentId) : undefined;
    return parent ? [parent, ...this.above(parent)] : [];
  }

  children(place: Place): readonly Place[] {
    return this.inside.get(placeIdOf(place)) ?? [];
  }

  /** Цель и всё над ней до своего полиса включительно; полис — он сам. */
  upToPolis(place: Place): Place[] {
    if (place.kind !== 'goal') return [place];
    const [parent] = this.above(place);
    return [place, ...(parent ? this.upToPolis(parent) : [])];
  }

  /** Место записи и цели над ним до своего полиса; места нет — пусто. */
  lineOf(ref: PlaceRef): Place[] {
    const at = this.byId.get(placeIdOf(ref));
    return at ? this.upToPolis(at) : [];
  }

  /** Внутри ли места запись; `alone` — без вложенных полисов. */
  holds(place: PlaceRef, ref: PlaceRef, alone: boolean): boolean {
    const at = this.byId.get(placeIdOf(ref));
    if (!at) return false;
    const line = alone ? this.upToPolis(at) : [at, ...this.above(at)];
    return line.some((one) => placeIdOf(one) === placeIdOf(place));
  }
}
