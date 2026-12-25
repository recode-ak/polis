import { F, type Timestamp } from 'dmg-core';
import * as v from 'valibot';

/** Запись истории объекта: что общего у любого вида; остальное — у каждого своё. */
export type ObjectRecord = {
  readonly kind: string;
  /** Место в истории объекта, с единицы. */
  readonly no: number;
  readonly at: Timestamp;
  /** Кто записал. */
  readonly by: string;
  readonly [field: string]: unknown;
};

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

/** Исправление: чьи слова, какие и новый текст. */
type Correction = ObjectRecord & {
  readonly record: number;
  readonly field: string;
  readonly text: string;
};

const isCorrection = (record: ObjectRecord): record is Correction =>
  record.kind === 'wordsCorrected';

/** Чьи слова: номер записи и её день. */
type RecordHead = Pick<ObjectRecord, 'no' | 'at'>;

/**
 * Слова записей с учётом исправлений: сама запись хранит первую редакцию,
 * каждая следующая — своей записью `wordsCorrected`.
 */
export class RecordWords {
  constructor(private readonly records: readonly ObjectRecord[]) {}

  words<F extends string>(
    record: RecordHead & Record<F, string>,
    field: F,
  ): Words {
    return this.editions(record, field, record[field]);
  }

  /** Запись по номеру; нет такой — `undefined`. */
  record(no: number): ObjectRecord | undefined {
    return this.records.find((record) => record.no === no);
  }

  /** Слова записи по номеру; нет записи или таких слов — `undefined`. */
  find(no: number, field: string): Words | undefined {
    const record = this.record(no);
    const original = record?.[field];
    return record && typeof original === 'string'
      ? this.editions(record, field, original)
      : undefined;
  }

  private editions(
    { no, at }: RecordHead,
    field: string,
    original: string,
  ): Words {
    const previous: { text: string; at: Timestamp }[] = [];
    let current = { text: original, at };
    for (const record of this.records) {
      if (!isCorrection(record)) continue;
      if (record.record !== no || record.field !== field) continue;
      previous.push(current);
      current = { text: record.text, at: record.at };
    }
    return previous.length > 0 ? { ...current, previous } : current;
  }
}
