import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';
import { PolisEvents } from '../../polis/contract';
import {
  PastStagesEvents,
  ProjectEvents,
  TaskEvents,
} from '../../projects/contract';

/** Событие, каким его видит «История»: подпись и поля. */
export type RecordedEvent = {
  readonly label: string;
  readonly payload: { readonly entries: v.ObjectEntries };
};
type EventGroup = { readonly [kind: string]: RecordedEvent };

/** Вид записи — имя события в своей группе. */
export const kindVo = <K extends string>(kind: K, label: string) =>
  v.pipe(v.literal(kind), v.description(`Вид: ${label}`));

/** Запись каждого вида: вид — имя события в группе, поля — его же. */
type RecordVo<G extends EventGroup> = {
  [K in keyof G & string]: v.ObjectSchema<
    { kind: ReturnType<typeof kindVo<K>> } & G[K]['payload']['entries'],
    undefined
  >;
}[keyof G & string];

/** Записи объекта — все события его группы: новое попадает сюда само. */
function recordsOf<G extends EventGroup>(group: G) {
  const kinds = Object.entries(group).map(([kind, { label, payload }]) =>
    v.object({ kind: kindVo(kind, label), ...payload.entries }),
  );
  // Виды перечислены на ходу, поэтому какой чей, знает только тип группы.
  return v.pipe(
    v.array(v.variant('kind', kinds as unknown as RecordVo<G>[])),
    v.description('Записи по порядку'),
  );
}

/** Поля записи, где слова: их исправляет автор. */
export const WORDS_FIELDS = [
  'basis',
  'reason',
  'ready',
  'where',
  'words',
] as const;

const object = <O extends string>(name: O) =>
  v.pipe(v.literal(name), v.description('Чья история'));

/**
 * История объекта: `uuid` — его, поля базы — от первой и последней записи.
 * Схема не строгая: файл событий по ней не переписывают, стирать нечего.
 */
export const HistoryState = v.variant('object', [
  v.object({
    ...BaseEntityFields,
    object: object('polis'),
    records: recordsOf(PolisEvents),
  }),
  v.object({
    ...BaseEntityFields,
    object: object('project'),
    records: recordsOf({ ...ProjectEvents, ...PastStagesEvents }),
  }),
  v.object({
    ...BaseEntityFields,
    object: object('task'),
    records: recordsOf(TaskEvents),
  }),
]);

export type HistoryState = v.InferOutput<typeof HistoryState>;

/** Запись любого объекта, как её хранит файл событий. */
export type StoredRecord = HistoryState['records'][number];

/** Отборы записей — для контракта чтения. */
export const HistoryFilterFields = {
  objectId: F.uuid('компании, проекта или задачи'),
  personId: v.pipe(
    v.optional(F.uuid('человека')),
    v.description(
      'Только записи об этом человеке; смена руководителя и принимающего, и вместе со своим полисом, — и о новом, и о прежнем; у задачи — кого назвали при постановке и смене людей, и новые, и прежние, а ещё кто взял и кто отказался; у задачи приложения — кого оно звало; нет — обо всех',
    ),
  ),
  since: v.pipe(
    v.optional(F.timestamp('начала')),
    v.description('С какого мига, включая его; нет — с самого начала'),
  ),
};
