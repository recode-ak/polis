import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import { bytesOf } from '../round/round-sheet';
import { AnswerErrors } from './answer.errors';
import {
  ANSWER_BYTES,
  AnswerState,
  type Place,
  type SaidAt,
} from './answer.state';
import { checkSaid, isAt, type Questions, type Unfit } from './answer-course';
import { isAnswer, type Said } from './said';

export const AnswerArDef = AggregateDef.define({
  name: 'answer',
  label: 'Ответ',
  description:
    'Слова одного спрошенного в круге: что он выбрал и сказал на каждый вопрос. Id — askedId его строки. Появляется с первым сказанным; закончил ли он, помнит круг. Пишет только сам спрошенный. Событий нет: из них слова было бы не стереть.',
  state: AnswerState,
  events: {},
  errors: AnswerErrors,
});

export class AnswerAr extends Aggregate<typeof AnswerArDef> {
  private constructor(state: AnswerState) {
    super(AnswerArDef, state);
  }

  /** Ещё ничего не сказано: записывать такой незачем. */
  static create(
    {
      askedId,
      roundId,
    }: { readonly askedId: string; readonly roundId: string },
    at: Timestamp,
  ): Result<AnswerAr, never> {
    return ok(
      new AnswerAr({
        ...AnswerAr.newState(askedId, at),
        ...{ roundId, said: [], lastSavedAt: at },
      }),
    );
  }

  static restore(snapshot: AnswerState): AnswerAr {
    return new AnswerAr(snapshot);
  }

  get roundId(): string {
    return this.state.roundId;
  }

  get said(): readonly SaidAt[] {
    return this.state.said;
  }

  get lastSavedAt(): Timestamp {
    return this.state.lastSavedAt;
  }

  /** Сказал хоть что-то: пропуски не в счёт. */
  get isAnswered(): boolean {
    return this.said.some(({ said }) => isAnswer(said));
  }

  /**
   * Весь ответ на один вопрос; `null` и пустой выбор снимают. `changed` нет —
   * так и было: писать нечего.
   */
  say(
    questions: Questions,
    { place, said }: { readonly place: Place; readonly said: Said | null },
    at: Timestamp,
  ): Result<
    { readonly changed: boolean },
    Unfit | ErrorOf<typeof AnswerErrors.TOO_LONG>
  > {
    const next =
      said && 'options' in said && said.options.length === 0 ? null : said;
    const fits = checkSaid(questions, place, said);
    if (!fits.ok) return fits;
    const before = this.said.find((each) => isAt(each, place));
    if (Bun.deepEquals(before?.said ?? null, next))
      return ok({ changed: false });
    return this.change(at, (draft) => {
      const others = draft.said.filter((each) => !isAt(each, place));
      draft.said = next ? [...others, { ...place, said: next }] : others;
      draft.lastSavedAt = at;
      if (bytesOf(draft.said) > ANSWER_BYTES)
        return AnswerErrors.TOO_LONG.err();
      return ok({ changed: true });
    });
  }
}
