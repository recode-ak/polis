import { TextFields, TextLimits } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import { areUnique } from '../round/round-sheet';

const OptionsField = v.pipe(
  v.array(F.string('Код варианта')),
  v.description('Коды выбранных вариантов'),
);

const clarifyOf = (text: v.GenericSchema<string>) =>
  v.pipe(
    v.optional(v.record(v.string(), text)),
    v.description('Уточнения: код варианта — слова; нет — без них'),
  );

const wordsOf = (text: v.GenericSchema<string>) =>
  v.strictObject({ words: text });

const SkippedVo = v.strictObject({
  skipped: v.pipe(v.literal(true), v.description('Вопрос пропущен')),
});

/** Сказанное на один вопрос, как оно хранится. */
export const SaidVo = v.pipe(
  v.union([
    v.strictObject({
      options: OptionsField,
      clarify: clarifyOf(TextFields.block('Уточнение к варианту')),
    }),
    wordsOf(TextFields.block('Ответ словами')),
    SkippedVo,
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
          clarify: clarifyOf(
            TextLimits.block(TextFields.block('Уточнение к варианту')),
          ),
        }),
        wordsOf(TextLimits.block(TextFields.block('Ответ словами'))),
        SkippedVo,
      ]),
    ),
  ),
  v.description(
    'Весь ответ на один вопрос: { options: [код], clarify?: { код: слова } } — выбор и уточнения к выбранному, { words } — слова, { skipped: true } — пропустить, null или пустой выбор — снять. Слова — до 4000 знаков',
  ),
);

/**
 * Как это хранится: пустой выбор — ничего, пустой список уточнений — то же,
 * что без него.
 */
export function toStore(said: Said | null): Said | null {
  if (!said || !('options' in said)) return said;
  const { options, clarify = {} } = said;
  if (options.length === 0) return null;
  return Object.keys(clarify).length > 0 ? said : { options };
}

/** То же ли сказано: порядок выбранного не важен. */
export const isSame = (one: Said | null, other: Said | null): boolean =>
  Bun.deepEquals(inOrder(one), inOrder(other));

const inOrder = (said: Said | null) =>
  said && 'options' in said
    ? { ...said, options: said.options.toSorted() }
    : said;

/** Сказал что-то, а не пропустил. */
export const isAnswer = (said: Said): boolean => !('skipped' in said);
