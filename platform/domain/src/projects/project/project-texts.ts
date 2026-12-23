import { F, type Timestamp } from 'dmg-core';
import * as v from 'valibot';
import type { ProjectRecordVo, WordsField } from './project.state';

type TextSchema = v.GenericSchema<string>;

/** Слова записи в ответах: нынешние и, если их исправляли, прежние. */
export function wordsVo(text: TextSchema, label: string) {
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

/** Чьи слова: номер записи и её день. */
type RecordHead = { readonly no: number; readonly at: Timestamp };

/** Слова записей с учётом исправлений: сами записи хранят первую редакцию. */
export class ProjectTexts {
  constructor(private readonly records: readonly ProjectRecordVo[]) {}

  words<F extends WordsField>(
    record: RecordHead & Record<F, string>,
    field: F,
  ): Words {
    return this.editions(record, field, record[field]);
  }

  /** Слова записи по номеру; нет записи или таких слов — `undefined`. */
  find(no: number, field: WordsField): Words | undefined {
    const record = this.records.find((r) => r.no === no);
    if (!record) return undefined;
    const said: { readonly [F in WordsField]?: string } & RecordHead = record;
    const original = said[field];
    return original === undefined
      ? undefined
      : this.editions(record, field, original);
  }

  private editions(
    { no, at }: RecordHead,
    field: WordsField,
    original: string,
  ): Words {
    const previous: { text: string; at: Timestamp }[] = [];
    let current = { text: original, at };
    for (const record of this.records) {
      if (record.kind !== 'wordsCorrected') continue;
      if (record.record !== no || record.field !== field) continue;
      previous.push(current);
      current = { text: record.text, at: record.at };
    }
    return previous.length > 0 ? { ...current, previous } : current;
  }
}
