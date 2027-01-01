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
import type { DeedBlocker, PlaceDeeds } from '../deeds/deeds.state';
import { type WeekBlocker, WeekSummaryState } from './week-summary.state';

export const WeekSummaryArDef = AggregateDef.define({
  name: 'weekSummary',
  label: 'Собранный отчёт за неделю',
  description:
    'Как стояли дела проекта или цели к концу недели и что по ним двигалось, сложенное polis из хода дел, задач и записей; модель не нужна. Один на место и неделю, собирается раз и не меняется; за неделю ничего не двигалось — он тихий. Отчёта нет, если неделю прислало приложение или место помечено. Прежние собраны словами из итогов дней и лежат как есть. Событий нет: в журнал полиса он не идёт.',
  state: WeekSummaryState,
  events: {},
  errors: {},
});

type CreateWeekSummary = {
  /** Выводится из места и последнего дня: второй раз тот же не запишется. */
  readonly uuid: string;
  readonly place: Place;
  readonly week: WeekDays;
  /** Миги её начала и конца. */
  readonly period: Pick<SummaryWindow, 'from' | 'to' | 'timeZone'>;
  readonly deeds: PlaceDeeds;
  /** Записи недели здесь и внутри, какими их застали. */
  readonly entered: readonly EntryRef[];
  /** За неделю ничего не двигалось. */
  readonly quiet: boolean;
};

/** Помеха, которую есть чем показать: миг остался лишь у прежних недель. */
export type LiveBlocker = DeedBlocker & Partial<Pick<WeekBlocker, 'at'>>;

export class WeekSummaryAr extends Aggregate<typeof WeekSummaryArDef> {
  private constructor(state: WeekSummaryState) {
    super(WeekSummaryArDef, state);
  }

  static create(
    { uuid, place, week, period, deeds, entered, quiet }: CreateWeekSummary,
    at: Timestamp,
  ): Result<WeekSummaryAr, never> {
    const { polisId, goalId, standing } = place;
    const { timeZone } = period;
    return ok(
      new WeekSummaryAr({
        ...WeekSummaryAr.newState(uuid, at),
        ...{ polisId, goalId, from: week.from, to: week.to },
        ...{ startsAt: period.from, endsAt: period.to, timeZone, standing },
        ...{ made: 'deeds', deeds, entered: [...entered] },
        ...(quiet && { quiet }),
        ...{ days: [], weeks: [] },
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

  /** Итоги дней, из которых составлен прежний. */
  get days(): readonly string[] {
    return this.state.days;
  }

  /** Вошедшие записи; у прежнего их помнят итоги дней. */
  get entered(): readonly EntryRef[] | undefined {
    return this.state.entered;
  }

  /** За неделю ничего не двигалось: это не дело. */
  get isQuiet(): boolean {
    return this.state.quiet === true;
  }

  /** Собран из дел; нет — прежний, словами. */
  get isOfDeeds(): boolean {
    return this.state.deeds !== undefined;
  }

  /** Что осталось мешать, и не показанное тоже. */
  get liveBlockers(): readonly LiveBlocker[] {
    const { words, deeds } = this.view();
    if (!words) return deeds?.blockers ?? [];
    return words.blockers.filter(({ maybeCleared }) => !maybeCleared);
  }

  /** Для показа: у прежнего помех — сколько видно и сколько осталось. */
  details() {
    const { uuid, polisId, goalId, from, to, createdAt, ...rest } = this.view();
    const { words, deeds, quiet, standing, made } = rest;
    return {
      ...{ id: uuid, polisId, goalId, from, to, made, at: createdAt },
      ...{ standing, deeds, quiet },
      words: words && {
        text: words.text,
        ...shownBlockers(words.blockers, goalId),
      },
    };
  }

  /**
   * Чего в нём нет, хотя стоит сейчас там же или внутри; `place` — где это
   * место теперь, `records` — записи его промежутка, `entered` — вошедшие.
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
