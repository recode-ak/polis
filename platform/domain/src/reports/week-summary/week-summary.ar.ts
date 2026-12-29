import {
  Aggregate,
  AggregateDef,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import type { SummaryWindow } from '../company-day/summary-time';
import type { WeekDays } from '../company-week/week-days';
import type { EntryRef } from '../day-summary/day-summary.state';
import { shownBlockers } from '../day-summary/summary-blockers';
import type {
  DayRecord,
  Place,
  PlaceRef,
  PlaceTree,
} from '../day-summary/summary-place';
import type { ComposedWeek } from './summary-week';
import { type WeekBlocker, WeekSummaryState } from './week-summary.state';

export const WeekSummaryArDef = AggregateDef.define({
  name: 'weekSummary',
  label: 'Собранный отчёт за неделю',
  description:
    'Что сделано за неделю по проекту или цели, собранное polis из итогов их же дней: пересказ модели, а итог на неделе один — он сам. Один на место и неделю, собирается раз и не меняется. Помнит, какие итоги и присланные недели в него вошли; рядом — что мешает, срок и сколько принято, их считает код. Отчёта нет, если неделю прислало приложение или место помечено. Событий нет: в журнал полиса он не идёт.',
  state: WeekSummaryState,
  events: {},
  errors: {},
});

type CreateWeekSummary = {
  /** Выводится из места и последнего дня: второй раз тот же не запишется. */
  readonly uuid: string;
  readonly place: Place;
  readonly week: WeekDays;
  /** Миги её начала и конца, по итогам дней. */
  readonly period: Pick<SummaryWindow, 'from' | 'to' | 'timeZone'>;
  readonly report: ComposedWeek;
  /** Кто пересказывал бы: остаётся только у пересказа. */
  readonly model: string;
};

export class WeekSummaryAr extends Aggregate<typeof WeekSummaryArDef> {
  private constructor(state: WeekSummaryState) {
    super(WeekSummaryArDef, state);
  }

  static create(
    { uuid, place, week, period, report, model }: CreateWeekSummary,
    at: Timestamp,
  ): Result<WeekSummaryAr, never> {
    const { polisId, goalId, standing } = place;
    const { text, blockers, made, days, weeks } = report;
    const { timeZone } = period;
    return ok(
      new WeekSummaryAr({
        ...WeekSummaryAr.newState(uuid, at),
        ...{ polisId, goalId, from: week.from, to: week.to },
        ...{ startsAt: period.from, endsAt: period.to, timeZone, standing },
        words: { text, blockers: [...blockers] },
        ...{ made, days: [...days], weeks: [...weeks] },
        model: made === 'model' ? model : undefined,
      }),
    );
  }

  static restore(snapshot: WeekSummaryState): WeekSummaryAr {
    return new WeekSummaryAr(snapshot);
  }

  /** О чём отчёт; полис — где цель стояла при сборке. */
  get place(): PlaceRef {
    const { polisId, goalId } = this.state;
    return { polisId, goalId };
  }

  /** Последний день: по нему отчёт относят к неделе. */
  get to(): string {
    return this.state.to;
  }

  /** Промежуток и пояс: по ним ищут записи недели. */
  get period(): Pick<SummaryWindow, 'from' | 'to' | 'timeZone'> {
    const { startsAt: from, endsAt: to, timeZone } = this.state;
    return { from, to, timeZone };
  }

  /** Итоги дней, из которых составлен. */
  get days(): readonly string[] {
    return this.state.days;
  }

  /** Что осталось мешать, и не показанное тоже. */
  get liveBlockers(): readonly WeekBlocker[] {
    const { blockers } = this.view().words;
    return blockers.filter(({ maybeCleared }) => !maybeCleared);
  }

  /** Для показа: помех — сколько видно и сколько осталось. */
  details() {
    const {
      uuid,
      polisId,
      goalId,
      from,
      to,
      words,
      standing,
      made,
      createdAt,
    } = this.view();
    return {
      ...{ id: uuid, polisId, goalId, from, to, made, at: createdAt },
      ...{
        text: words.text,
        standing,
        ...shownBlockers(words.blockers, goalId),
      },
    };
  }

  /**
   * Чего в нём нет, хотя стоит сейчас там же или внутри; `place` — где это
   * место теперь, `records` — записи его промежутка, `entered` — вошедшие в
   * его дни.
   */
  missed(
    records: readonly DayRecord[],
    entered: readonly EntryRef[],
    tree: PlaceTree,
    place: PlaceRef,
  ): DayRecord[] {
    const known = new Set(entered.map(({ id }) => id));
    return records.filter(
      (record) => !known.has(record.id) && tree.holds(place, record, false),
    );
  }
}
