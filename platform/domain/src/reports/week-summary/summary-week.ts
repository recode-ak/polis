import { ok, type Result } from 'dmg-core';
import {
  type Place,
  type PlaceRef,
  PlaceTree,
  placeIdOf,
} from '../day-summary/summary-place';
import { wholeOf } from '../day-summary/summary-text';
import {
  type SummaryOfDay,
  type WeekRecord,
  weekBlockers,
} from './week-blockers';
import { IS_WEEK_RETOLD, WEEK_LIMITS as LIMITS } from './week-instructions';
import { type InsideWeek, WeekQuestion } from './week-question';
import type { WeekBlocker } from './week-summary.state';

/** Неделя, присланная приложением; слов нет — стёрта, назван человек — о нём. */
export type SentWeek = PlaceRef & {
  readonly id: string;
  readonly personId?: string | undefined;
  readonly text?: string | undefined;
};

/** Отчёт о неделе, каким его составили. */
export type ComposedWeek = {
  /** Пересказ модели, единственный итог дня или перечень вместо пересказа. */
  readonly made: 'model' | 'day' | 'list';
  readonly text: string;
  /** Все, по порядку показа; сколько видно, решает показ. */
  readonly blockers: readonly WeekBlocker[];
  /** Id вошедших итогов дня и присланных недель. */
  readonly days: readonly string[];
  readonly weeks: readonly string[];
};

/** Отчёт места: либо готов без модели, либо сперва вопрос ей. */
export type WeekDraft =
  | { readonly place: Place; readonly report: ComposedWeek }
  | {
      readonly place: Place;
      readonly question: string;
      /** Ответ модели → отчёт; не вышло — причина, без слов. */
      readonly read: (
        said: Result<unknown, string>,
      ) => Result<ComposedWeek, string>;
      /** Перечень кодом: ждать модель больше нельзя. */
      readonly listed: () => ComposedWeek;
    };

/** Всё, из чего складывают неделю компании. */
type Gathered = {
  readonly places: readonly Place[];
  /** Итоги дней этой недели, и собранные в прежних полисах цели. */
  readonly days: readonly SummaryOfDay[];
  readonly sent?: readonly SentWeek[];
  /** Записи недели: по ним видно, что в теме записали и без помехи. */
  readonly records?: readonly WeekRecord[];
  /** Цели, ставшие проектами: id цели → её полис. Прежние дни — тоже его. */
  readonly projects?: ReadonlyMap<string, string>;
  /** Последний день недели. */
  readonly until: string;
  readonly isRetold?: boolean;
};
/** «10 января»; день — без пояса, поэтому UTC. */
const DATE = new Intl.DateTimeFormat('ru-RU', {
  ...{ day: 'numeric', month: 'long', timeZone: 'UTC' },
});

/** Действует ли на место метка: своя или чужая снаружи. */
type IsMarked = (place: PlaceRef) => boolean;

/**
 * Отчёты за неделю у проектов и целей. Места друг от друга не зависят: каждому
 * хватает итогов своих дней. Сам никого не спрашивает и ничего не пишет.
 */
export class SummaryWeek {
  private readonly tree: PlaceTree;
  private readonly daysAt: ReadonlyMap<string, readonly SummaryOfDay[]>;
  /** Общие недели, со словами: о людях модели не уходит ничего (И58). */
  private readonly sentAt: ReadonlyMap<string, readonly InsideWeek[]>;
  private readonly records: readonly WeekRecord[];
  private readonly until: string;
  private readonly isRetold: boolean;
  private isMarked: IsMarked = () => false;

  constructor({
    places,
    days,
    sent = [],
    records = [],
    projects = new Map(),
    until,
    isRetold = IS_WEEK_RETOLD,
  }: Gathered) {
    this.until = until;
    this.isRetold = isRetold;
    const now = <T extends PlaceRef>(ref: T): T => {
      const own = projects.get(ref.goalId ?? '');
      return own ? { ...ref, polisId: own, goalId: undefined } : ref;
    };
    this.tree = new PlaceTree(places);
    this.daysAt = Map.groupBy(
      days
        .filter(({ made }) => made !== 'none')
        .map((one) => ({ ...now(one), blockers: one.blockers.map(now) }))
        .sort((a, b) => a.to - b.to),
      placeIdOf,
    );
    const general = sent.flatMap(({ personId, text, ...week }) =>
      text && !personId ? [{ ...now(week), text }] : [],
    );
    this.sentAt = new Map(
      [...Map.groupBy(general, placeIdOf)].map(([id, weeks]) => [
        id,
        weeks.map((week) => ({ ...week, name: this.tree.nameOf(week) ?? '' })),
      ]),
    );
    this.records = records.map(now);
  }

  /** Метки на этот миг: их ставят и пока модель отвечает. */
  mark(isMarked: IsMarked): void {
    this.isMarked = isMarked;
  }

  /**
   * Кладём ли отчёт мы: о проекте или цели, без метки и пока приложение не
   * прислало своего.
   */
  isOurs(place: Place): boolean {
    const isDeal = place.kind === 'goal' || place.kind === 'project';
    return (
      isDeal && !this.sentAt.has(placeIdOf(place)) && !this.isMarked(place)
    );
  }

  /** Чем составить отчёт места; нет — кладёт не polis или дней не было. */
  draft(place: Place): WeekDraft | undefined {
    const days = this.daysAt.get(placeIdOf(place)) ?? [];
    const [only, ...more] = days;
    if (!only || !this.isOurs(place)) return undefined;
    const inside = this.sentInside(place, days);
    const blockers = this.unmarked(weekBlockers(days, this.records));
    const entered = { days: days.map(({ id }) => id), weeks: [] };
    if (more.length === 0 && inside.length === 0) {
      const { text } = only;
      return { place, report: { made: 'day', text, blockers, ...entered } };
    }
    const listed = (): ComposedWeek => ({
      ...{ ...entered, made: 'list', blockers: this.unmarked(blockers) },
      text: days
        .toReversed()
        .map((day) => this.lineOfDay(day))
        .join('\n'),
    });
    if (!this.isRetold) return { place, report: listed() };
    const about = { days, inside, blockers, until: this.until };
    const question = new WeekQuestion(place, about, this.tree);
    return {
      ...{ place, question: question.text },
      read: (said) => {
        const res = said.ok ? question.read(said.value) : said;
        if (!res.ok) return res;
        const { text, weeks } = res.value;
        const left = this.unmarked(res.value.blockers);
        return ok({ ...entered, made: 'model', text, blockers: left, weeks });
      },
      listed,
    };
  }

  /** С днём, кроме последнего в неделе: иначе давнее прочтут как нынешнее. */
  private lineOfDay({ day, text }: SummaryOfDay): string {
    const said =
      day === this.until ? text : `${DATE.format(new Date(day))}: ${text}`;
    return wholeOf(said, LIMITS.line);
  }

  /**
   * Присланное о местах внутри, самых верхних. Дни такого места уже вошли в
   * итоги этого — модель услышала бы об одном дважды.
   */
  private sentInside(
    place: Place,
    days: readonly SummaryOfDay[],
  ): InsideWeek[] {
    const heard = new Set(
      days.flatMap(({ entered }) => entered.map(({ id }) => id)),
    );
    return this.tree.children(place).flatMap((child) => {
      const id = placeIdOf(child);
      const weeks = this.sentAt.get(id);
      if (!weeks) return this.sentInside(child, days);
      const own = (this.daysAt.get(id) ?? []).flatMap((day) => day.entered);
      return own.some(({ id }) => heard.has(id)) ? [] : weeks;
    });
  }

  /** Пометить место могли и после сборки дня: помех оттуда не берём. */
  private unmarked(blockers: readonly WeekBlocker[]): WeekBlocker[] {
    return blockers.filter((blocker) => !this.isMarked(blocker));
  }
}
