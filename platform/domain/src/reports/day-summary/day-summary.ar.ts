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
import { shownBlockers } from './summary-blockers';
import type { DayRecord, Place, PlaceRef, PlaceTree } from './summary-place';

export const DaySummaryArDef = AggregateDef.define({
  name: 'daySummary',
  label: 'Итог дня',
  description:
    'Что сделано за день по цели или в полисе: состояние, задачи, темы и помехи дел, а прислало приложение — его слова. Один на место и промежуток, собирается раз и не меняется. Помнит, какие записи в него вошли; рядом — срок, сколько принято и минуты. Итог ничего не принимает. Событий нет: в журнал полиса он не идёт.',
  state: DaySummaryState,
  events: {},
  errors: DaySummaryErrors,
});

type CreateDaySummary = {
  /** Выводится из места и конца промежутка: второй раз тот же не запишется. */
  readonly uuid: string;
  readonly place: Place;
  readonly window: SummaryWindow;
  readonly summary: ComposedSummary;
};

export class DaySummaryAr extends Aggregate<typeof DaySummaryArDef> {
  private constructor(state: DaySummaryState) {
    super(DaySummaryArDef, state);
  }

  static create(
    { uuid, place, window, summary }: CreateDaySummary,
    at: Timestamp,
  ): Result<DaySummaryAr, never> {
    const { polisId, goalId, standing } = place;
    const { from, to, timeZone } = window;
    return ok(
      new DaySummaryAr({
        ...DaySummaryAr.newState(uuid, at),
        ...{ polisId, goalId, day: dayOfSummary(to, window) },
        ...{ from, to, timeZone, standing },
        ...summary,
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

  /** Для показа: помех у слов — сколько видно и сколько осталось. */
  details() {
    const { uuid, polisId, goalId, day, from, to, timeZone } = this.view();
    const { words, deeds, standing, minutes, made, entered } = this.view();
    return {
      ...{ summaryId: uuid, polisId, goalId, day, from, to, timeZone },
      ...{ standing, minutes, made, entered, deeds },
      words: words && {
        ...{ text: words.text, people: words.people },
        ...shownBlockers(words.blockers, goalId),
      },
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

  /** Каким его составили. */
  composed(): ComposedSummary {
    const { words, deeds, made, alone, entered, minutes } = this.view();
    return { words, deeds, made, alone, entered, minutes };
  }
}
