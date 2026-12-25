import { F, type Timestamp } from 'dmg-core';
import * as v from 'valibot';
import type { RecordFields } from './record-fields';

/** Запись истории объекта: общие поля; остальное — у каждого вида своё. */
export type ObjectRecord = Readonly<
  v.InferOutput<v.ObjectSchema<typeof RecordFields, undefined>>
> & { readonly kind: string; readonly [field: string]: unknown };

/** Слова записи в ответах: нынешние и, если их исправляли, прежние. */
export function wordsVo(text: v.GenericSchema<string>, label: string) {
  return v.pipe(
    v.object({
      text,
      at: F.timestamp('этой редакции'),
      previous: v.pipe(
        v.optional(
          v.array(
            v.object({
              text: F.string('Прежние слова'),
              at: F.timestamp('прежней редакции'),
            }),
          ),
        ),
        v.description(
          'Прежние редакции от старой к новой; нет — слова не исправляли',
        ),
      ),
    }),
    v.description(label),
  );
}

/** Слова записи и день, когда их написали; рядом — прежние редакции. */
export type Words = v.InferOutput<ReturnType<typeof wordsVo>>;

/** Новая редакция слов; прежняя — рядом, после более старых. */
export function reworded(
  { text: was, at: since, previous = [] }: Words,
  text: string,
  at: Timestamp,
): Words {
  return { text, at, previous: [...previous, { text: was, at: since }] };
}

/** Исправление: чьи слова, какие и новый текст. */
type Correction = ObjectRecord & {
  readonly record: number;
  readonly field: string;
  readonly text: string;
};

const isCorrection = (record: ObjectRecord): record is Correction =>
  record.kind === 'wordsCorrected';

/**
 * Слова записей с учётом исправлений: сама запись хранит первую редакцию,
 * каждая следующая — своей записью `wordsCorrected`.
 */
export class RecordWords {
  constructor(private readonly records: readonly ObjectRecord[]) {}

  /** Запись по номеру; нет такой — `undefined`. */
  record(no: number): ObjectRecord | undefined {
    return this.records.find((record) => record.no === no);
  }

  /** Слова записи по номеру; нет записи или таких слов — `undefined`. */
  find(no: number, field: string): Words | undefined {
    const said = this.record(no);
    const original = said?.[field];
    if (!said || typeof original !== 'string') return undefined;
    let words: Words = { text: original, at: said.at };
    for (const record of this.records) {
      if (!isCorrection(record)) continue;
      if (record.record !== no || record.field !== field) continue;
      words = reworded(words, record.text, record.at);
    }
    return words;
  }
}
