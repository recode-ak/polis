import {
  Aggregate,
  AggregateDef,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import { dayOfSummary, type SummaryWindow } from '../company-day/summary-time';
import { type ComposedSummary, DaySummaryState } from './day-summary.state';
import type { Place, PlaceRef } from './summary-place';

export const DaySummaryArDef = AggregateDef.define({
  name: 'daySummary',
  label: 'Итог дня',
  description:
    'Что сделано за день по цели или в полисе: пересказ модели, а запись одна — она сама, прислало приложение — его слова. Один на место и промежуток, собирается раз и не меняется. Помнит, какие записи в него вошли; рядом — что мешает, срок и сколько принято, их считает код. Итог ничего не принимает. Событий нет: в журнал полиса он не идёт.',
  state: DaySummaryState,
  events: {},
  errors: {},
});

type CreateDaySummary = {
  /** Выводится из места и конца промежутка: второй раз тот же не запишется. */
  readonly uuid: string;
  readonly place: Place;
  readonly window: SummaryWindow;
  readonly summary: ComposedSummary;
  /** Кто пересказывал бы: остаётся только у пересказа. */
  readonly model: string;
};

export class DaySummaryAr extends Aggregate<typeof DaySummaryArDef> {
  private constructor(state: DaySummaryState) {
    super(DaySummaryArDef, state);
  }

  static create(
    { uuid, place, window, summary, model }: CreateDaySummary,
    at: Timestamp,
  ): Result<DaySummaryAr, never> {
    const { polisId, goalId, standing } = place;
    const { from, to, timeZone } = window;
    const { text, people, blockers, made, alone, entered } = summary;
    return ok(
      new DaySummaryAr({
        ...DaySummaryAr.newState(uuid, at),
        ...{ polisId, goalId, day: dayOfSummary(to, window) },
        ...{ from, to, timeZone, standing },
        words: { text, people, blockers },
        ...{ made, alone, entered },
        model: made === 'model' ? model : undefined,
      }),
    );
  }

  static restore(snapshot: DaySummaryState): DaySummaryAr {
    return new DaySummaryAr(snapshot);
  }

  /** О чём итог; полис — где цель стояла при сборке. */
  get place(): PlaceRef {
    const { polisId, goalId } = this.state;
    return { polisId, goalId };
  }

  get day(): string {
    return this.state.day;
  }

  /** До какого мига он собран. */
  get to(): Timestamp {
    return this.state.to;
  }

  /** Для итога уровнем выше. */
  composed(): ComposedSummary {
    const { words, made, alone, entered } = this.view();
    return { ...words, made, alone, entered };
  }
}
