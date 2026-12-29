import { type Author, authorFields } from '@polis/kernel';
import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import { ReportErrors } from './report.errors';
import { DAY_MINUTES, ReportState } from './report.state';

export const ReportArDef = AggregateDef.define({
  name: 'report',
  label: 'Отчёт',
  description:
    'Что сделано за день — к полису или к его цели: чей это труд, кто записал и какими словами. Записывает приложение, которое ведёт полис, или человек о себе; id даёт клиент, и повтор второй записи не заводит. Слова правит и стирает только записавший: правка оставляет прежние рядом, стирание убирает все, а день, место и след остаются. Событий у отчётов нет: из истории слова было бы не стереть.',
  state: ReportState,
  events: {},
  errors: ReportErrors,
});

/** Строка общего отчёта о человеке. */
type Line = { readonly personId: string; readonly text: string };

/** Слова отчёта целиком: текст и, у общего, строки о людях и минуты. */
export type ReportText = {
  readonly text: string;
  readonly people?: readonly Line[] | undefined;
  /** Время людей, со слов приложения. */
  readonly minutes?: number | undefined;
};

/** Новый отчёт; строки людей и минуты сверх суток вместе с `personId` не пускает вход операции. */
export type CreateReport = ReportText & {
  readonly uuid: string;
  readonly polisId: string;
  readonly goalId?: string | undefined;
  readonly day: string;
  /** Чей труд; нет — общий. */
  readonly personId?: string | undefined;
};

export class ReportAr extends Aggregate<typeof ReportArDef> {
  private constructor(state: ReportState) {
    super(ReportArDef, state);
  }

  /** `by` — кто записал; вправе ли он и годится ли день, сверила операция. */
  static create(
    { uuid, polisId, goalId, day, personId, ...said }: CreateReport,
    by: Author,
    at: Timestamp,
  ): Result<ReportAr, never> {
    return ok(
      new ReportAr({
        ...ReportAr.newState(uuid, at),
        ...{ polisId, day, at },
        ...(goalId && { goalId }),
        ...(personId && { personId }),
        ...authorFields(by),
        words: editionOf(said, at),
      }),
    );
  }

  static restore(snapshot: ReportState): ReportAr {
    return new ReportAr(snapshot);
  }

  get polisId(): string {
    return this.state.polisId;
  }

  /** Цель, к которой отчёт; нет — к самому полису. */
  get goalId(): string | undefined {
    return this.state.goalId;
  }

  get day(): string {
    return this.state.day;
  }

  /** Чей труд; нет — общий отчёт. */
  get personId(): string | undefined {
    return this.state.personId;
  }

  /** Когда записали. */
  get at(): Timestamp {
    return this.state.at;
  }

  /** Отчёт сейчас — для ответов. */
  details() {
    const { uuid, polisId, goalId, day, personId, by, app, at } = this.state;
    const { words, erasedAt } = this.state;
    return {
      ...{ reportId: uuid, polisId, goalId, day, personId },
      ...{ by, app, at, words, erasedAt },
    };
  }

  /** Записал ли именно он: человек или приложение, сделавшее это само. */
  isBy(author: Author): boolean {
    const { by, app } = this.state;
    return typeof author === 'string' ? by === author : app === author.app;
  }

  /**
   * Тот же ли это отчёт, что прислали ещё раз. Совпало лишь с прежней
   * редакцией — другой: иначе повторивший счёл бы записанным то, чего уже нет.
   */
  ensureSame(
    { uuid, polisId, goalId, day, personId, ...said }: CreateReport,
    author: Author,
  ): Result<
    void,
    ErrorOf<typeof ReportErrors.ID_TAKEN> | ErrorOf<typeof ReportErrors.ERASED>
  > {
    const { words } = this.state;
    if (!words) return ReportErrors.ERASED.err();
    const same =
      this.polisId === polisId &&
      this.goalId === goalId &&
      this.day === day &&
      this.personId === personId &&
      this.isBy(author) &&
      isSameText(words, said);
    return same ? ok() : ReportErrors.ID_TAKEN.err({ reportId: uuid });
  }

  /** Слова называют целиком: не названы строки людей или минуты — их больше нет. */
  revise(
    said: ReportText,
    at: Timestamp,
  ): Result<
    void,
    | ErrorOf<typeof ReportErrors.ERASED>
    | ErrorOf<typeof ReportErrors.NOT_SUMMARY>
    | ErrorOf<typeof ReportErrors.NO_MINUTES>
    | ErrorOf<typeof ReportErrors.OVER_DAY>
    | ErrorOf<typeof ReportErrors.NOTHING_CHANGED>
  > {
    return this.change(at, (draft) => {
      const { words, personId, by } = draft;
      if (!words) return ReportErrors.ERASED.err();
      if (personId && said.people) return ReportErrors.NOT_SUMMARY.err();
      const { minutes } = said;
      if (by && minutes !== undefined) return ReportErrors.NO_MINUTES.err();
      if (personId && minutes !== undefined && minutes > DAY_MINUTES) {
        return ReportErrors.OVER_DAY.err();
      }
      if (isSameText(words, said)) return ReportErrors.NOTHING_CHANGED.err();
      const { previous = [], ...was } = words;
      draft.words = { ...editionOf(said, at), previous: [...previous, was] };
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

const editionOf = ({ text, people, minutes }: ReportText, at: Timestamp) => ({
  text,
  ...(people && { people: people.map((line) => ({ ...line })) }),
  ...(minutes !== undefined && { minutes }),
  at,
});

/** Тот же текст, те же минуты и те же строки, в том же порядке. */
const isSameText = (was: ReportText, said: ReportText): boolean =>
  was.text === said.text &&
  was.minutes === said.minutes &&
  linesOf(was) === linesOf(said);

const linesOf = ({ people }: ReportText) =>
  JSON.stringify(people?.map(({ personId, text }) => [personId, text]));
