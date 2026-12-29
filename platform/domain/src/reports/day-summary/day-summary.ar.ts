import {
  Aggregate,
  AggregateDef,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import { dayOfSummary, type SummaryWindow } from '../company-day/summary-time';
import { DaySummaryErrors } from './day-summary.errors';
import { type ComposedSummary, DaySummaryState } from './day-summary.state';
import type { DayRecord, Place, PlaceRef, PlaceTree } from './summary-place';

export const DaySummaryArDef = AggregateDef.define({
  name: 'daySummary',
  label: 'Итог дня',
  description:
    'Что сделано за день по цели или в полисе: пересказ модели, а запись одна — она сама, прислало приложение — его слова. Один на место и промежуток, собирается раз и не меняется. Помнит, какие записи в него вошли; рядом — что мешает, срок, сколько принято и минуты, их считает код. Итог ничего не принимает. Событий нет: в журнал полиса он не идёт.',
  state: DaySummaryState,
  events: {},
  errors: DaySummaryErrors,
});

/** Сколько помех видно; остальные — числом, а хранятся все. */
const SHOWN = { goal: 20, above: 5 };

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
    const { text, people, blockers, made, alone, entered, minutes } = summary;
    return ok(
      new DaySummaryAr({
        ...DaySummaryAr.newState(uuid, at),
        ...{ polisId, goalId, day: dayOfSummary(to, window) },
        ...{ from, to, timeZone, standing },
        words: { text, people, blockers },
        ...{ made, alone, entered, minutes },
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

  /** Промежуток и пояс, по которому считали его дни. */
  get period(): Pick<DaySummaryState, 'from' | 'to' | 'timeZone'> {
    const { from, to, timeZone } = this.state;
    return { from, to, timeZone };
  }

  /** До какого мига он собран. */
  get to(): Timestamp {
    return this.state.to;
  }

  /** Для показа: помех — сколько видно и сколько осталось. */
  details() {
    const { uuid, polisId, goalId, day, from, to, timeZone } = this.view();
    const { words, standing, minutes, made, entered } = this.view();
    const { text, people, blockers } = words;
    const shown = blockers.slice(0, goalId ? SHOWN.goal : SHOWN.above);
    const more = blockers.length - shown.length;
    return {
      ...{ summaryId: uuid, polisId, goalId, day, from, to, timeZone },
      ...{ text, people, blockers: shown, standing, minutes, made, entered },
      moreBlockers: more > 0 ? more : undefined,
    };
  }

  /**
   * Чего в нём нет, хотя стоит сейчас там же или внутри; `place` — где это
   * место теперь, `records` — записи его промежутка. Рассказало приложение —
   * без записей вложенных полисов: у них свои итоги.
   */
  missed(
    records: readonly DayRecord[],
    tree: PlaceTree,
    place: PlaceRef,
  ): DayRecord[] {
    const entered = new Set(this.state.entered.map(({ id }) => id));
    const alone = this.state.alone === true;
    return records.filter(
      (record) => !entered.has(record.id) && tree.holds(place, record, alone),
    );
  }

  /** Для итога уровнем выше. */
  composed(): ComposedSummary {
    const { words, made, alone, entered, minutes } = this.view();
    return { ...words, made, alone, entered, minutes };
  }
}
