import { type ObjectRecord, RecordWords } from '@polis/kernel';
import { Aggregate, AggregateDef } from 'dmg-core';
import * as v from 'valibot';
import type {
  HistoryFilter,
  HistoryList,
  SaidRecord,
} from './history.ar.types';
import { HistoryErrors } from './history.errors';
import { HistoryState, type StoredRecord, WORDS_FIELDS } from './history.state';

export const HistoryArDef = AggregateDef.define({
  name: 'history',
  label: 'История',
  description:
    'Записи одной компании, одного проекта или одной задачи по порядку. Это события объекта: сама история ничего не меняет, id у неё — его.',
  state: HistoryState,
  events: {},
  errors: HistoryErrors,
});

/** О ком запись; у смены руководителя, принимающего и людей задачи — и прежние. */
function peopleOf(record: StoredRecord): string[] {
  const people: (string | null | undefined)[] = [];
  if ('personId' in record) people.push(record.personId);
  if ('previousLeaderId' in record) people.push(record.previousLeaderId);
  if ('managerId' in record) people.push(record.managerId);
  if ('assigneeId' in record) people.push(record.assigneeId);
  if ('personIds' in record) people.push(...(record.personIds ?? []));
  if ('acceptorId' in record) people.push(record.acceptorId);
  if ('was' in record) {
    const { was } = record;
    if ('managerId' in was) people.push(was.managerId);
    if ('acceptorId' in was) people.push(was.acceptorId);
    if ('assigneeId' in was) people.push(was.assigneeId);
    if ('personIds' in was) people.push(...(was.personIds ?? []));
  }
  // Взял и отказался сам: о ком запись, говорит её автор.
  if (record.kind === 'taken' || record.kind === 'declined') {
    people.push(record.by);
  }
  return people.filter((id) => typeof id === 'string');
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
    // Ветки одинаковы, но в каждой записи — своего объекта.
    switch (state.object) {
      case 'polis':
        return { object: 'polis', records: this.read(state.records, filter) };
      case 'project':
        return { object: 'project', records: this.read(state.records, filter) };
      case 'task':
        return { object: 'task', records: this.read(state.records, filter) };
    }
  }

  /** Все, кого история называет; повторы возможны. */
  peopleIds(): readonly string[] {
    return this.state.records.flatMap((record) =>
      record.by === undefined
        ? peopleOf(record)
        : [record.by, ...peopleOf(record)],
    );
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
    const words = WORDS_FIELDS.map((field) => [
      field,
      this.words.find(record.no, field),
    ]).filter(([, said]) => said !== undefined);
    // Полей слов у записи столько же, сколько было: меняется только их вид.
    return { ...record, ...Object.fromEntries(words) } as SaidRecord<R>;
  }
}
