import type { Author } from '@polis/kernel';
import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import type { ReportText } from '../report/report.ar';
import { ReportErrors } from '../report/report.errors';
import { WeekReportState } from './week-report.state';

export const WeekReportArDef = AggregateDef.define({
  name: 'weekReport',
  label: 'Присланный отчёт за неделю',
  description:
    'Что сделано за неделю словами приложения, которое ведёт полис: к полису, к его цели или, у цели, об одном человеке. Id даёт приложение, он общий с отчётами о дне. Слова правит и стирает только записавшее: правка оставляет прежние рядом, стирание убирает все, а дни, место и след остаются. Событий нет: из истории слова было бы не стереть.',
  state: WeekReportState,
  events: {},
  // Ошибки — у отчёта о дне: отказы те же, а в графе у ошибки один агрегат.
  errors: {},
});

/** Новый отчёт за неделю; человека без цели и обратные дни не пускает вход операции. */
export type CreateWeekReport = {
  readonly uuid: string;
  readonly polisId: string;
  readonly goalId?: string | undefined;
  /** О чьём труде; нет — общий. */
  readonly personId?: string | undefined;
  readonly from: string;
  readonly to: string;
  readonly text: string;
};

export class WeekReportAr extends Aggregate<typeof WeekReportArDef> {
  private constructor(state: WeekReportState) {
    super(WeekReportArDef, state);
  }

  /** `by` — кто записал; вправе ли оно и годятся ли дни, сверила операция. */
  static create(
    { uuid, polisId, goalId, personId, from, to, text }: CreateWeekReport,
    { app }: { readonly app: string },
    at: Timestamp,
  ): Result<WeekReportAr, never> {
    return ok(
      new WeekReportAr({
        ...WeekReportAr.newState(uuid, at),
        ...{ polisId, from, to, app, at },
        ...(goalId && { goalId }),
        ...(personId && { personId }),
        words: { text, at },
      }),
    );
  }

  static restore(snapshot: WeekReportState): WeekReportAr {
    return new WeekReportAr(snapshot);
  }

  get polisId(): string {
    return this.state.polisId;
  }

  /** Цель, о которой отчёт; нет — о самом полисе. */
  get goalId(): string | undefined {
    return this.state.goalId;
  }

  /** Последний день: по нему отчёт относят к неделе компании. */
  get to(): string {
    return this.state.to;
  }

  /** Когда записали. */
  get at(): Timestamp {
    return this.state.at;
  }

  /** Для показа; слов нет — их стёрли. */
  details() {
    const { uuid, polisId, goalId, personId, app, ...rest } = this.view();
    const { from, to, at, words } = rest;
    return {
      ...{ reportId: uuid, polisId, goalId, personId, app },
      ...{ from, to, at, words },
    };
  }

  /** Записало ли именно это приложение; человек недель не пишет. */
  isBy(author: Author): boolean {
    return typeof author !== 'string' && author.app === this.state.app;
  }

  /** Та же ли это неделя, что прислали ещё раз; прежняя редакция — уже другая. */
  ensureSame(
    { uuid, polisId, goalId, personId, from, to, text }: CreateWeekReport,
    author: Author,
  ): Result<
    void,
    ErrorOf<typeof ReportErrors.ID_TAKEN> | ErrorOf<typeof ReportErrors.ERASED>
  > {
    const { state } = this;
    if (!state.words) return ReportErrors.ERASED.err();
    const same =
      state.polisId === polisId &&
      state.goalId === goalId &&
      state.personId === personId &&
      state.from === from &&
      state.to === to &&
      state.words.text === text &&
      this.isBy(author);
    return same ? ok() : ReportErrors.ID_TAKEN.err({ reportId: uuid });
  }

  /** Строк о людях и минут у недели нет: названы — отказ, а не молчание. */
  revise(
    { text, people, minutes }: ReportText,
    at: Timestamp,
  ): Result<
    void,
    | ErrorOf<typeof ReportErrors.ERASED>
    | ErrorOf<typeof ReportErrors.NOT_SUMMARY>
    | ErrorOf<typeof ReportErrors.NO_MINUTES>
    | ErrorOf<typeof ReportErrors.NOTHING_CHANGED>
  > {
    return this.change(at, (draft) => {
      const { words } = draft;
      if (!words) return ReportErrors.ERASED.err();
      if (people) return ReportErrors.NOT_SUMMARY.err();
      if (minutes !== undefined) return ReportErrors.NO_MINUTES.err();
      if (words.text === text) return ReportErrors.NOTHING_CHANGED.err();
      const { previous = [], ...was } = words;
      draft.words = { text, at, previous: [...previous, was] };
      return ok();
    });
  }

  /** Стереть слова вместе с прежними; уже стёрты — ничего не меняется. */
  erase(at: Timestamp): Result<void, never> {
    if (!this.state.words) return ok();
    return this.change(at, (draft) => {
      delete draft.words;
      draft.erasedAt = at;
      return ok();
    });
  }
}
