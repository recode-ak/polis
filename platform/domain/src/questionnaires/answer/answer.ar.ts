import { bytesOf } from '@polis/kernel';
import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import type { Question } from '../round/round-sheet';
import { AnswerErrors } from './answer.errors';
import {
  ANSWER_BYTES,
  AnswerState,
  type Place,
  type PreviousAt,
  type SaidAt,
  type Told,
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
import { isAnswer, isSame, type Said, toStore } from './said';

export const AnswerArDef = AggregateDef.define({
  name: 'answer',
  label: 'Ответ',
  description:
    'Слова одного спрошенного в круге: что он выбрал и сказал на каждый вопрос и о ком решил говорить. Id — askedId его строки. Появляется с первым сказанным или отмеченным; сказанное хранится, только пока его спрашивают; закончил ли он, помнит круг. После «Готово» исправленное и стёртое остаётся в прежних, с днём. Пишет только сам спрошенный. Событий нет: прежнее он хранит сам, а в «Историю» слова не идут.',
  state: AnswerState,
  events: {},
  errors: AnswerErrors,
});

/** Ответ на один вопрос; `null` снимает. */
type Saying = { readonly place: Place; readonly said: Said | null };
type TooLong = ErrorOf<typeof AnswerErrors.TOO_LONG>;

/** Без пропусков: их не показывают, и прежними они не становятся. */
const toldIn = (said: readonly SaidAt[]): SaidAt[] =>
  said.filter((at) => isAnswer(at.said));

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
        ...{ roundId, said: [], previous: [], picked: {}, lastSavedAt: at },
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

  /** Что говорил после «Готово» прежде: исправленное и стёртое, по дням. */
  get previous(): readonly PreviousAt[] {
    return this.state.previous;
  }

  /** Всё, что от ответа видно: по нему судят, о ком в нём сказано. */
  get everTold(): Told {
    const { said, previous, picked } = this.state;
    return { said: [...said, ...previous], picked };
  }

  get revisedAt(): Timestamp | undefined {
    return this.state.revisedAt;
  }

  get erasedAt(): Timestamp | undefined {
    return this.state.erasedAt;
  }

  /** О ком решил говорить: код части — люди. */
  get picked(): AnswerState['picked'] {
    return this.state.picked;
  }

  get lastSavedAt(): Timestamp {
    return this.state.lastSavedAt;
  }

  /**
   * Весь ответ на один вопрос; `null` и пустой выбор снимают. Ветка от этого
   * выключилась — её ответы сняты. `changed` нет — так и было: писать нечего.
   */
  say(
    questions: Questions,
    saying: Saying,
    at: Timestamp,
  ): Result<{ readonly changed: boolean }, Unfit | TooLong> {
    const fits = checkSaid(questions, this, saying);
    if (!fits.ok) return fits;
    return this.put(questions, saying, { at, finished: false });
  }

  /** Правка законченного: сменённое остаётся рядом, новое — со своим днём, а обязательный не снять. */
  revise(
    questions: Questions,
    saying: Saying,
    at: Timestamp,
  ): Result<
    { readonly changed: boolean },
    Unfit | TooLong | ErrorOf<typeof AnswerErrors.ERASED>
  > {
    const { erasedAt } = this;
    if (erasedAt !== undefined) return AnswerErrors.ERASED.err({ erasedAt });
    const fits = checkSaid(questions, this, saying);
    if (!fits.ok) return fits;
    return this.isTakenOff(fits.value, saying)
      ? AnswerErrors.REQUIRED.err()
      : this.put(questions, saying, { at, finished: true });
  }

  /** Снимают ли сказанное на обязательный вопрос. */
  private isTakenOff({ required }: Question, { place, said }: Saying): boolean {
    const isTold = this.said.some((each) => isAt(each, place));
    return !!required && isTold && toStore(said) === null;
  }

  private put(
    questions: Questions,
    { place, said }: Saying,
    { at, finished }: { readonly at: Timestamp; readonly finished: boolean },
  ): Result<{ readonly changed: boolean }, TooLong> {
    const next = toStore(said);
    const before = this.said.find((each) => isAt(each, place));
    if (isSame(before?.said ?? null, next)) return ok({ changed: false });
    return this.change(at, (draft) => {
      const others = draft.said.filter((each) => !isAt(each, place));
      // У черновика дня нет: его слова — днём «Готово».
      const day = finished && { at };
      const fresh = next && { ...place, said: next, ...day };
      const told = fresh ? [...others, fresh] : others;
      const now = saidOnPath(questions, { ...draft, said: told });
      if (finished) {
        const gone = toldIn(this.said).filter(
          (was) => !now.some((each) => Bun.deepEquals(each, was)),
        );
        draft.previous.push(...gone.map((was) => ({ ...was, until: at })));
        draft.revisedAt = at;
      }
      draft.said = now;
      draft.lastSavedAt = at;
      return bytesOf(now) + bytesOf(draft.previous) > ANSWER_BYTES
        ? AnswerErrors.TOO_LONG.err()
        : ok({ changed: true });
    });
  }

  /** Стирание ставит день, а сказанное уходит в прежние; второй раз — ничего. */
  erase(at: Timestamp): Result<void, never> {
    if (this.erasedAt !== undefined) return ok();
    return this.change(at, (draft) => {
      const gone = toldIn(this.said);
      draft.previous.push(
        ...gone.map((was) => ({ ...was, until: at, erased: true as const })),
      );
      draft.said = [];
      draft.erasedAt = at;
      return ok();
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
