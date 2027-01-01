import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import {
  dayAt,
  daysAfter,
  GATHERED_WITHIN_MS,
  type SummaryTime,
} from '../company-day/summary-time';
import { CompanyWeekErrors } from './company-week.errors';
import { CompanyWeekState } from './company-week.state';
import {
  DEFAULT_WEEK_TIME,
  gatherAt,
  lastDayBy,
  lastDayOf,
  type WeekDays,
  type WeekRule,
  type WeekTime,
  weekOf,
} from './week-days';

export const CompanyWeekArDef = AggregateDef.define({
  name: 'companyWeek',
  label: 'Неделя компании',
  description:
    'Как у компании дни делятся на недели и когда складывают отчёт за неделю: одно на всё, что внутри неё, кроме вложенных компаний. День и час называет организатор; не названы — понедельник, 9:00. Здесь же — по какой день недели обработаны и какую собирают сейчас. Самих недель не хранит: неделю считают из дня и правил. Id записи — polisId компании. Записей в «Историю» нет: нынешнего назвавшего отдаёт getWeekTime.',
  state: CompanyWeekState,
  events: {},
  errors: CompanyWeekErrors,
});

type Draft = Pick<CompanyWeekState, 'rules' | 'named' | 'upTo' | 'started'>;
/** Неделя и миг, когда её собирают. */
export type GatheredWeek = WeekDays & { readonly gatherAt: Timestamp };
/** Неделя дня; мигов нет — polis в неё больше ничего не положит. */
export type AwaitedWeek = WeekDays & {
  readonly gatherAt?: Timestamp;
  /** К этому мигу собрана наверняка, если сервис не стоял. */
  readonly waitUntil?: Timestamp;
};

/** По какой день недели определены: смена расписания их не касается. */
const settledTo = ({ started, upTo }: Draft): string => started?.to ?? upTo;

function gathered(week: WeekDays, { named }: Draft, day: SummaryTime) {
  const at = gatherAt(week.to, named ?? DEFAULT_WEEK_TIME, day);
  return { ...week, gatherAt: at };
}

/**
 * Начатая, а нет её — последняя из тех, чей час прошёл; ни один не прошёл —
 * первая необработанная.
 */
function nextOf(state: Draft, now: Timestamp, day: SummaryTime): GatheredWeek {
  const { rules, started, upTo } = state;
  if (started) {
    const { from, to, gatherAt } = started;
    return { from, to, gatherAt };
  }
  const after = (to: string) =>
    gathered(weekOf(daysAfter(to, 1), rules), state, day);
  let week = after(upTo);
  for (;;) {
    const next = after(week.to);
    if (next.gatherAt > now) return week;
    week = next;
  }
}

/** Час недели прошёл — она начата; те, что старше неё, пропущены. */
function start(draft: Draft, at: Timestamp, week: GatheredWeek): void {
  if (draft.started || week.gatherAt > at) return;
  draft.upTo = daysAfter(week.from, -1);
  draft.started = { ...week, at };
}

export class CompanyWeekAr extends Aggregate<typeof CompanyWeekArDef> {
  private constructor(state: CompanyWeekState) {
    super(CompanyWeekArDef, state);
  }

  /**
   * Расписание обычное, а недели, чей час уже прошёл, обработаны: прошлого не
   * поднимаем.
   */
  static create(
    companyId: string,
    at: Timestamp,
    day: SummaryTime,
  ): Result<CompanyWeekAr, never> {
    let { to } = weekOf(dayAt(at, day.timeZone), []);
    while (gatherAt(to, DEFAULT_WEEK_TIME, day) > at) to = daysAfter(to, -7);
    const state = { ...CompanyWeekAr.newState(companyId, at), upTo: to };
    return ok(new CompanyWeekAr({ ...state, rules: [] }));
  }

  static restore(snapshot: CompanyWeekState): CompanyWeekAr {
    return new CompanyWeekAr(snapshot);
  }

  /** Кто и когда назвал день и час; нет — действуют обычные. */
  get named(): CompanyWeekState['named'] {
    return this.state.named;
  }

  /** По какой день, ГГГГ-ММ-ДД, недели обработаны. */
  get upTo(): string {
    return this.state.upTo;
  }

  /** Неделю уже собирают. */
  get isStarted(): boolean {
    return this.state.started !== undefined;
  }

  /** Сложена ли эта неделя из дел; нет — прежняя или ещё не обработана. */
  isOfDeeds({ from }: Pick<WeekDays, 'from'>): boolean {
    const { deedsFrom } = this.state;
    return deedsFrom !== undefined && from >= deedsFrom;
  }

  /** В какой неделе этот день. */
  weekOf(day: string): WeekDays {
    return weekOf(day, this.state.rules);
  }

  /** Ближайшая необработанная; `day` — час и пояс итога дня. */
  next(now: Timestamp, day: SummaryTime): GatheredWeek {
    return nextOf(this.state, now, day);
  }

  /**
   * Неделя дня и когда её соберут. Простой пропускает недели: их не ждут, хотя
   * они ещё не обработаны; `day` — час и пояс итога дня.
   */
  gatheringOf(date: string, now: Timestamp, day: SummaryTime): AwaitedWeek {
    const { started } = this.state;
    const awaited = ({ from, to, gatherAt }: GatheredWeek): AwaitedWeek => {
      return { from, to, gatherAt, waitUntil: gatherAt + GATHERED_WITHIN_MS };
    };
    if (started && started.from <= date && date <= started.to) {
      return awaited(started);
    }
    const week = this.weekOf(date);
    const after = { ...this.state, upTo: settledTo(this.state) };
    const next = nextOf({ ...after, started: undefined }, now, day);
    const isAwaited = week.from >= next.from;
    return isAwaited ? awaited(gathered(week, this.state, day)) : week;
  }

  /**
   * Назвать день и час; без `time` — вернуть обычные. Прошедшие недели на
   * месте: неделю, чей час настал, начинаем здесь же, по прежнему расписанию,
   * а новое действует со следующего дня. Правило, по которому ещё ничего не
   * начато, уходит, будто его не называли, — если час его недели не настал уже
   * после того, как его назвали.
   */
  setTime(
    time: WeekTime | undefined,
    by: string,
    at: Timestamp,
    day: SummaryTime,
  ): Result<void, ErrorOf<typeof CompanyWeekErrors.TIME_SAME>> {
    return this.change(at, (draft) => {
      const { named } = draft;
      if (named?.weekday === time?.weekday && named?.hour === time?.hour) {
        return CompanyWeekErrors.TIME_SAME.err();
      }
      const isWorked = ({ since }: WeekRule) => since <= settledTo(draft);
      const due = nextOf(draft, at, day);
      // Стояли: недели до неё уже пропущены, и новое расписание их не вернёт.
      const isIdle = due.from > daysAfter(settledTo(draft), 1);
      if (draft.rules.every(isWorked) || (named && due.gatherAt > named.at)) {
        start(draft, at, due);
      }
      const worked = draft.rules.filter(isWorked);
      const last = lastDayOf(time, day.hour);
      const since = daysAfter(settledTo(draft), 1);
      const isSame = last === lastDayBy(worked);
      draft.rules = isSame ? worked : [...worked, { since, last }];
      if (time) {
        draft.named = { weekday: time.weekday, hour: time.hour, by, at };
      } else delete draft.named;
      // Не стояли, а час прошёл сразу у нескольких новых недель — начинаем с
      // первой: задание взяло бы последнюю, и дни первой пропали бы.
      const first = gathered(weekOf(since, draft.rules), draft, day);
      const isSkipped = nextOf(draft, at, day).from > first.from;
      if (isSkipped && !isIdle) start(draft, at, first);
      return ok();
    });
  }

  /** Час недели настал — начать её; рано или уже начата — остаётся как было. */
  begin(at: Timestamp, day: SummaryTime): Result<void, never> {
    return this.change(at, (draft) => {
      start(draft, at, nextOf(draft, at, day));
      return ok();
    });
  }

  /** Начатая неделя обработана: собраны все места или собирать нечего. */
  finish(at: Timestamp): Result<void, never> {
    return this.change(at, (draft) => {
      draft.upTo = settledTo(draft);
      draft.deedsFrom ??= draft.started?.from;
      delete draft.started;
      return ok();
    });
  }
}
