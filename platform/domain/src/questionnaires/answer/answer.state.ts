import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';
import { RoundFields } from '../round/round.state';
import { SaidVo } from './said';

/** Ответ целиком — до стольких байт. */
export const ANSWER_BYTES = 100 * 1024;

/** Где сказано: часть, вопрос и, в части о людях, о ком. */
const PlaceFields = {
  part: F.string('Код части'),
  personId: v.pipe(
    v.optional(F.uuid('человека, о котором сказано')),
    v.description('О ком; нет — часть не о людях'),
  ),
  question: F.string('Код вопроса'),
};

/** О ком решил говорить: код части — люди. */
export const PickedVo = v.pipe(
  F.sensitive(v.record(v.string(), v.array(F.uuid('человека')))),
  v.description(
    'О ком решил говорить: код части — люди. Только части, где отвечающий отмечает сам; части нет — ещё не решил',
  ),
);

export const SaidAtVo = v.strictObject({ ...PlaceFields, said: SaidVo });

export const AnswerFields = {
  askedId: RoundFields.asked.askedId,
  ...PlaceFields,
  lastSavedAt: F.timestamp('последнего сохранения'),
};

/** Схема строгая: незнакомое поле останавливает чтение, а не стирается. */
export const AnswerState = v.strictObject({
  ...BaseEntityFields,
  roundId: RoundFields.roundId,
  /** Целиком мимо журнала операций: и слова, и выбор, и о ком. */
  said: v.pipe(
    F.sensitive(v.array(SaidAtVo)),
    v.description('Что сказано, по вопросам'),
  ),
  picked: PickedVo,
  lastSavedAt: AnswerFields.lastSavedAt,
});

export type AnswerState = v.InferOutput<typeof AnswerState>;
export type SaidAt = AnswerState['said'][number];
/** Место в ответе: один вопрос об одном человеке. */
export type Place = Omit<SaidAt, 'said'>;
/** Что человек уже решил: сказанное и отмеченные. */
export type Told = {
  readonly said: readonly SaidAt[];
  readonly picked: AnswerState['picked'];
};
/** Ещё ничего. */
export const NOTHING: Told = { said: [], picked: {} };
