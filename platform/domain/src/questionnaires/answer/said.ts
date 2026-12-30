import { TextFields, TextLimits } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import { areUnique } from '../round/round-sheet';

const OptionsField = v.pipe(
  v.array(F.string('Код варианта')),
  v.description('Коды выбранных вариантов'),
);

const wordsOf = (text: v.GenericSchema<string>) =>
  v.strictObject({ words: text });

/** Сказанное на один вопрос, как оно хранится. */
export const SaidVo = v.pipe(
  v.union([
    v.strictObject({
      options: OptionsField,
      clarify: v.pipe(
        v.optional(
          v.record(v.string(), TextFields.block('Уточнение к варианту')),
        ),
        v.description('Уточнения: код варианта — слова; нет — без них'),
      ),
    }),
    wordsOf(TextFields.block('Ответ словами')),
    v.strictObject({
      skipped: v.pipe(v.literal(true), v.description('Вопрос пропущен')),
    }),
  ]),
  v.description('Ответ на один вопрос: выбранное, слова или «пропустил»'),
);

export type Said = v.InferOutput<typeof SaidVo>;

/** Сказанное на входе: слова — с пределом; `null` снимает ответ. */
export const SaidInput = v.pipe(
  F.sensitive(
    v.nullable(
      v.union([
        v.strictObject({
          options: v.pipe(
            OptionsField,
            v.check((codes) => areUnique(codes), 'Вариант в ответе — один раз'),
          ),
        }),
        wordsOf(TextLimits.block(TextFields.block('Ответ словами'))),
      ]),
    ),
  ),
  v.description(
    'Весь ответ на один вопрос: { options: [код] } — выбор, { words } — слова до 4000 знаков, null или пустой выбор — снять. Пока не работают и отвечают отказом: clarify и { skipped: true }',
  ),
);

/** Сказал что-то, а не пропустил. */
export const isAnswer = (said: Said): boolean => !('skipped' in said);
