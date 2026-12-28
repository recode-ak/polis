import { type PlaceRef, placeIdOf } from '../day-summary/summary-place';
import type { ReportingMarkAr } from './reporting-mark.ar';

type MarkPolis = {
  readonly polisId: string;
  readonly parentId?: string | undefined;
};
/** Дело; `polisId` — кто им управляет, `goalId` — внешняя цель. */
type MarkDeal = {
  readonly projectId: string;
  readonly polisId: string;
  readonly goalId?: string | undefined;
  readonly ownPolisId?: string | undefined;
};
/** Действующая метка и место, где она стоит. */
export type ActingMark = {
  readonly at: PlaceRef;
  readonly record: ReportingMarkAr;
};

/**
 * Какая метка действует: своя, а нет её — ближайшая снаружи, до верхнего
 * полиса и сквозь вложенную компанию. Полисы и дела нужны все, что над местом.
 */
export class NearestMark {
  private readonly polises: ReadonlyMap<string, MarkPolis>;
  private readonly deals: ReadonlyMap<string, MarkDeal>;
  /** Свой полис → дела: спрашивают о каждой записи дня. */
  private readonly owning: ReadonlyMap<string | undefined, readonly MarkDeal[]>;
  private readonly records: ReadonlyMap<string, ReportingMarkAr>;

  constructor(
    polises: readonly MarkPolis[],
    deals: readonly MarkDeal[],
    records: readonly ReportingMarkAr[],
  ) {
    this.polises = new Map(polises.map((polis) => [polis.polisId, polis]));
    this.deals = new Map(deals.map((deal) => [deal.projectId, deal]));
    this.owning = Map.groupBy(deals, ({ ownPolisId }) => ownPolisId);
    this.records = new Map(records.map((record) => [record.uuid, record]));
  }

  of(place: PlaceRef): ActingMark | undefined {
    const at = this.standing(place);
    const record = this.recordAt(at);
    if (record?.mark) return { at, record };
    const outer = this.outerOf(at);
    return outer && this.of(outer);
  }

  /** Стоит ли действующая метка на самом месте. */
  isHere(place: PlaceRef): boolean {
    const acting = this.of(place);
    return acting !== undefined && placeIdOf(acting.at) === placeIdOf(place);
  }

  /**
   * Что сказано о самом месте, и «снята». У проекта своей записи нет — та, что
   * стояла на нём, пока он был целью.
   */
  recordAt(place: PlaceRef): ReportingMarkAr | undefined {
    const own = this.records.get(placeIdOf(place));
    if (own || place.goalId) return own;
    return this.owning
      .get(place.polisId)
      ?.map(({ projectId }) => this.records.get(projectId))
      .find((record) => record !== undefined);
  }

  /** Цель, ставшая проектом, — это уже её полис. */
  private standing({ polisId, goalId }: PlaceRef): PlaceRef {
    const own = goalId && this.deals.get(goalId)?.ownPolisId;
    return own ? { polisId: own } : { polisId, goalId };
  }

  private outerOf({ polisId, goalId }: PlaceRef): PlaceRef | undefined {
    if (!goalId) {
      const parentId = this.polises.get(polisId)?.parentId;
      return parentId ? { polisId: parentId } : undefined;
    }
    const outer = this.deals.get(this.deals.get(goalId)?.goalId ?? '');
    return { polisId: outer?.polisId ?? polisId, goalId: outer?.projectId };
  }
}
