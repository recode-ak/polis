import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import type { EndingWeek } from '../week-summary/ending-week';
import { CompanyDayErrors } from './company-day.errors';
import { CompanyDayState } from './company-day.state';
import { CompanyDayNoticeEvents } from './company-day-notice.events';
import {
  DEFAULT_SUMMARY_TIME,
  endOfSummary,
  isPatienceOver,
  type SummaryTime,
  type SummaryWindow,
  windowAfter,
} from './summary-time';

export const CompanyDayArDef = AggregateDef.define({
  name: 'companyDay',
  label: 'День компании',
  description:
    'Час, в который у компании кончается один итог дня и начинается следующий: один на всё, что внутри неё, кроме вложенных компаний. Называет организатор; не назван — действует 5:00 по Asia/Oral. Здесь же — докуда итоги собраны и какой промежуток собирают сейчас. Id записи — polisId компании. Записей в «Историю» нет: нынешнего назвавшего отдаёт getSummaryTime; наружу — весть, что итог готов.',
  state: CompanyDayState,
  events: CompanyDayNoticeEvents,
  errors: CompanyDayErrors,
});

/** Итог самой компании: о чём и за какой промежуток. */
type CompanySummary = {
  readonly summaryId: string;
  readonly day: string;
  readonly from: Timestamp;
  readonly to: Timestamp;
  readonly made: string;
  /** Неделя, которую он кончает. */
  readonly week?: EndingWeek | undefined;
};

export class CompanyDayAr extends Aggregate<typeof CompanyDayArDef> {
  private constructor(state: CompanyDayState) {
    super(CompanyDayArDef, state);
  }

  /** Час ещё не назван и ничего не собрано. */
  static create(companyId: string, at: Timestamp): Result<CompanyDayAr, never> {
    return ok(new CompanyDayAr(CompanyDayAr.newState(companyId, at)));
  }

  static restore(snapshot: CompanyDayState): CompanyDayAr {
    return new CompanyDayAr(snapshot);
  }

  /** Кто и когда назвал час; нет — действует тот, что по умолчанию. */
  get named(): CompanyDayState['named'] {
    return this.state.named;
  }

  /** Докуда собрано; нет — сборка ни разу не шла. */
  get upTo(): Timestamp | undefined {
    return this.state.upTo;
  }

  /** Собраны ли итоги за этот день, ГГГГ-ММ-ДД, — все, если сменили час. */
  hasCollected(day: string): boolean {
    const { upTo, named } = this.state;
    const end = endOfSummary(day, named ?? DEFAULT_SUMMARY_TIME);
    return upTo !== undefined && upTo >= end;
  }

  /** Промежуток уже собирают. */
  get isStarted(): boolean {
    return this.state.started !== undefined;
  }

  /** Ждать модель дальше нельзя: вместо пересказа — перечень. */
  isOutOfPatience(now: Timestamp): boolean {
    return isPatienceOver(this.state.started?.at, now);
  }

  /**
   * Начатый промежуток, а нет его — следующий по нынешнему часу. `collected` —
   * докуда собрано помимо этой записи: полис мог стать компанией вчера.
   */
  window(now: Timestamp, collected?: Timestamp): SummaryWindow {
    const { upTo, started, named } = this.state;
    if (started && upTo !== undefined) {
      const { to, hour, timeZone } = started;
      return { from: upTo, to, hour, timeZone };
    }
    const known = [upTo, collected].filter((at) => at !== undefined);
    const from = known.length > 0 ? Math.max(...known) : undefined;
    return windowAfter(from, now, named ?? DEFAULT_SUMMARY_TIME);
  }

  /** Прежний час и кто его назвал не остаются. */
  setTime(
    { hour, timeZone }: SummaryTime,
    by: string,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof CompanyDayErrors.TIME_SAME>> {
    return this.change(at, (draft) => {
      const { named } = draft;
      if (named?.hour === hour && named.timeZone === timeZone) {
        return CompanyDayErrors.TIME_SAME.err();
      }
      draft.named = { hour, timeZone, by, at };
      return ok();
    });
  }

  /** Собирать с этого мига: того, что было раньше, не собираем. */
  startFrom(from: Timestamp, at: Timestamp): Result<void, never> {
    return this.change(at, (draft) => {
      draft.upTo = from;
      return ok();
    });
  }

  /** Сборка промежутка началась; уже начатый остаётся как был. */
  begin(
    { from, to, hour, timeZone }: SummaryWindow,
    at: Timestamp,
  ): Result<void, never> {
    return this.change(at, (draft) => {
      draft.upTo = from;
      draft.started ??= { to, hour, timeZone, at };
      return ok();
    });
  }

  /**
   * Промежуток собран весь: следующий — встык. Весть — приложению-хозяину
   * компании, `app`, и только когда ему есть что показать.
   */
  finish(
    at: Timestamp,
    app?: string,
    summary?: CompanySummary,
  ): Result<void, never> {
    return this.change(at, (draft, emit) => {
      draft.upTo = draft.started?.to ?? draft.upTo;
      delete draft.started;
      if (app && summary && summary.made !== 'none') {
        const { summaryId, day, from, to, week } = summary;
        const about = { app, polisId: this.uuid, summaryId, day, from, to };
        const ending = week && { week };
        emit(CompanyDayNoticeEvents.summaryReady.make({ ...about, ...ending }));
      }
      return ok();
    });
  }
}
