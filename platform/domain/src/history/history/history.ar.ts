import { type ObjectRecord, RecordWords } from '@polis/kernel';
import { Aggregate, AggregateDef } from 'dmg-core';
import * as v from 'valibot';
import type {
  HistoryFilter,
  HistoryList,
  SaidRecord,
  WordsField,
} from './history.ar.types';
import { HistoryErrors } from './history.errors';
import { HistoryState, type StoredRecord } from './history.state';

export const HistoryArDef = AggregateDef.define({
  name: 'history',
  label: 'История',
  description:
    'Записи одной компании или одного проекта по порядку. Это события объекта: сама история ничего не меняет, id у неё — его.',
  state: HistoryState,
  events: {},
  errors: HistoryErrors,
});

const WORDS: readonly WordsField[] = [
  'basis',
  'reason',
  'ready',
  'where',
  'words',
];

/** О ком запись, кроме автора; у смены руководителя — оба. */
function peopleOf(record: StoredRecord): string[] {
  const people: string[] = [];
  if ('personId' in record) people.push(record.personId);
  if ('previousLeaderId' in record) people.push(record.previousLeaderId);
  if ('managerId' in record) people.push(record.managerId);
  if (record.kind === 'managerAssigned') people.push(record.was.managerId);
  return people;
}

export class HistoryAr extends Aggregate<typeof HistoryArDef> {
  private readonly words: RecordWords;

  private constructor(state: HistoryState) {
    super(HistoryArDef, state);
    this.words = new RecordWords(state.records);
  }

  /** Записи объекта по порядку, как их отдал файл событий: хоть одна есть. */
  static restore(
    objectId: string,
    records: readonly [ObjectRecord, ...ObjectRecord[]],
  ): HistoryAr {
    const [first] = records;
    const state = {
      uuid: objectId,
      createdAt: first.at,
      updatedAt: records.at(-1)?.at,
      version: records.length,
      object: first.object,
      records,
    };
    return new HistoryAr(v.parse(HistoryState, state));
  }

  /** Записи по отбору; номера и слова — из полной истории. */
  list(filter: HistoryFilter = {}): HistoryList {
    const { state } = this;
    return state.object === 'polis'
      ? { object: state.object, records: this.read(state.records, filter) }
      : { object: state.object, records: this.read(state.records, filter) };
  }

  /** Все, кого история называет; повторы возможны. */
  peopleIds(): readonly string[] {
    return this.state.records.flatMap((record) => [
      record.by,
      ...peopleOf(record),
    ]);
  }

  private read<R extends StoredRecord>(
    records: readonly R[],
    { personId, since = 0 }: HistoryFilter,
  ): SaidRecord<R>[] {
    return records
      .filter(
        (record) =>
          record.at >= since &&
          (personId === undefined || peopleOf(record).includes(personId)),
      )
      .map((record) => this.said(record));
  }

  /** Та же запись, где слова — нынешние и с прежними редакциями. */
  private said<R extends StoredRecord>(record: R): SaidRecord<R> {
    const words = WORDS.map((field) => [
      field,
      this.words.find(record.no, field),
    ]).filter(([, said]) => said !== undefined);
    // Полей слов у записи столько же, сколько было: меняется только их вид.
    return { ...record, ...Object.fromEntries(words) } as SaidRecord<R>;
  }
}
