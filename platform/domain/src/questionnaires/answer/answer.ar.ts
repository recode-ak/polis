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
import {
  addedTo,
  checkSaid,
  isAt,
  type Marked,
  type Questions,
  saidOnPath,
  type Unfit,
} from './answer-course';
import { isAnswer, type Said, toStore } from './said';

export const AnswerArDef = AggregateDef.define({
  name: 'answer',
  label: 'Ответ',
  description:
    'Слова одного спрошенного в круге: что он выбрал и сказал на каждый вопрос и о ком решил говорить. Id — askedId его строки. Появляется с первым сказанным или отмеченным; сказанное хранится, только пока его спрашивают; закончил ли он, помнит круг. Пишет только сам спрошенный. Событий нет: из них слова было бы не стереть.',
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
        ...{ roundId, said: [], picked: {}, lastSavedAt: at },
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

  /** О ком решил говорить: код части — люди. */
  get picked(): AnswerState['picked'] {
    return this.state.picked;
  }

  get lastSavedAt(): Timestamp {
    return this.state.lastSavedAt;
  }

  /** Сказал хоть что-то: пропуски не в счёт. */
  get isAnswered(): boolean {
    return this.said.some(({ said }) => isAnswer(said));
  }

  /**
   * Весь ответ на один вопрос; `null` и пустой выбор снимают. Ветка от этого
   * выключилась — её ответы сняты. `changed` нет — так и было: писать нечего.
   */
  say(
    questions: Questions,
    { place, said }: { readonly place: Place; readonly said: Said | null },
    at: Timestamp,
  ): Result<
    { readonly changed: boolean },
    Unfit | ErrorOf<typeof AnswerErrors.TOO_LONG>
  > {
    const fits = checkSaid(questions, this, { place, said });
    if (!fits.ok) return fits;
    const next = toStore(said);
    const before = this.said.find((each) => isAt(each, place));
    if (Bun.deepEquals(before?.said ?? null, next))
      return ok({ changed: false });
    return this.change(at, (draft) => {
      const others = draft.said.filter((each) => !isAt(each, place));
      const told = next ? [...others, { ...place, said: next }] : others;
      draft.said = saidOnPath(questions, { ...draft, said: told });
      draft.lastSavedAt = at;
      if (bytesOf(draft.said) > ANSWER_BYTES)
        return AnswerErrors.TOO_LONG.err();
      return ok({ changed: true });
    });
  }

  /** О ком из отмечаемых спросить сервис людей: добавлен и ещё не отмечен. */
  strangers(questions: Questions, marked: Marked) {
    const added = addedTo(questions, marked);
    if (!added.ok) return added;
    const known = this.picked[marked.part] ?? [];
    return ok(added.value.filter((personId) => !known.includes(personId)));
  }

  /**
   * О ком скажет в этой части: весь список, пустой — ни о ком. Сняли человека —
   * снято и сказанное о нём. `changed` нет — так и было. Знает ли добавленных
   * сервис людей, сверила операция.
   */
  mark(questions: Questions, marked: Marked, at: Timestamp) {
    const added = addedTo(questions, marked);
    if (!added.ok) return added;
    const { part, personIds } = marked;
    if (Bun.deepEquals(this.picked[part], personIds))
      return ok({ changed: false });
    return this.change(at, (draft) => {
      draft.picked[part] = [...personIds];
      draft.said = saidOnPath(questions, draft);
      draft.lastSavedAt = at;
      return ok({ changed: true });
    });
  }
}
