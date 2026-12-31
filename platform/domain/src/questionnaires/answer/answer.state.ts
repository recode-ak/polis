import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';
import { GoneFields } from '../gone';
import { RoundFields } from '../round/round.state';
import { SaidVo } from './said';

/** Ответ целиком, со всеми редакциями, — до стольких байт. */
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

/** День одного слова: «Готово» — один на ответ, а сказано бывает и в другой. */
export const SaidDayField = v.pipe(
  v.optional(F.timestamp('слова')),
  v.description(
    'Когда сказано, если не в день «Готово»: сказал правкой или слово перенесено с прежним днём; нет — считай от finishedAt',
  ),
);

export const SaidAtVo = v.strictObject({
  ...{ ...PlaceFields, said: SaidVo },
  at: SaidDayField,
});

export const PreviousAtVo = v.strictObject({
  ...SaidAtVo.entries,
  ...GoneFields,
});

export const AnswerFields = {
  askedId: RoundFields.asked.askedId,
  ...PlaceFields,
  lastSavedAt: F.timestamp('последнего сохранения'),
  revisedAt: v.pipe(
    v.optional(F.timestamp('правки')),
    v.description('Когда правил после «Готово»; нет — не правил'),
  ),
  erasedAt: v.pipe(
    v.optional(F.timestamp('стирания')),
    v.description('Когда стёр ответ; нет — не стирал'),
  ),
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
  previous: v.pipe(
    F.sensitive(v.array(PreviousAtVo)),
    v.description(
      'Сказанное после «Готово» прежде, по дням: исправленное и стёртое',
    ),
  ),
  picked: PickedVo,
  lastSavedAt: AnswerFields.lastSavedAt,
  revisedAt: AnswerFields.revisedAt,
  erasedAt: AnswerFields.erasedAt,
});

export type AnswerState = v.InferOutput<typeof AnswerState>;
export type SaidAt = AnswerState['said'][number];
export type PreviousAt = AnswerState['previous'][number];
/** Место в ответе: один вопрос об одном человеке. */
export type Place = Omit<SaidAt, 'said' | 'at'>;
/** Что человек уже решил: сказанное и отмеченные. */
export type Told = {
  readonly said: readonly SaidAt[];
  readonly picked: AnswerState['picked'];
};
/** Ещё ничего. */
export const NOTHING: Told = { said: [], picked: {} };
