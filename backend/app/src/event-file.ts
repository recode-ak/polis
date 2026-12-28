import { RecordFields } from '@polis/kernel';
import { type EventEnvelope, JsonFile, Lock, type Outbox } from 'dmg-core/app';
import * as v from 'valibot';
import type { LoggedRecord, RecordFile, RecordLog } from './record-log';

const Rows = v.array(v.unknown());

const Owned = v.object({ objectId: v.string() });

/** Чья строка: до разбора остального, чтобы опечатка закрыла один объект. */
const objectOf = (row: unknown): unknown =>
  v.is(Owned, row) ? row.objectId : undefined;

/** Общее у строк любого события; остальные поля остаются как есть. */
const RecordRows = v.array(
  v.looseObject({
    uuid: v.string(),
    objectId: v.string(),
    event: v.string(),
    ...RecordFields,
  }),
);

type RecordRow = v.InferOutput<typeof RecordRows>[number];

/** Где лежат строки: файл или, без сервиса, память. */
type RowsFile = Pick<JsonFile, 'read' | 'write'>;

/** То, что ложится в строку. */
type StoredEvent = Pick<
  EventEnvelope,
  'eventId' | 'aggregateId' | 'name' | 'payload'
>;

/**
 * Строка файла: чьё событие, какое и что в нём. Причина и сквозной id
 * остаются в журнале операций — там событие ищут по `uuid`.
 */
function rowOf({ eventId, aggregateId, name, payload }: StoredEvent) {
  // Поля события описывает его Def, конверт их типа не знает.
  const fields = payload as object;
  return { uuid: eventId, objectId: aggregateId, event: name, ...fields };
}

/** Строка → запись: `polis.polis.renamed` — это `renamed` у `polis`. */
function recordOf(row: RecordRow): LoggedRecord {
  const { uuid: _, objectId: __, event, ...said } = row;
  const [, object = '', kind = ''] = event.split('.');
  return { ...said, object, kind };
}

/**
 * События всех модулей в одном JSON-файле, новые в конце: его читают и правят
 * руками, как соседние. Только хранит — шину за ним ставит сборка. Пишет по
 * одному, но в пределах процесса: разные процессы разводит замок каталога
 * (D-PL-29).
 */
export class EventFile implements Outbox, RecordLog, RecordFile {
  private readonly lock = new Lock();
  private readonly file: RowsFile;

  constructor(file: string | RowsFile) {
    this.file = typeof file === 'string' ? new JsonFile(file) : file;
  }

  put(events: readonly StoredEvent[]): Promise<void> {
    return this.lock.run(async () => {
      const rows = v.parse(Rows, await this.rows());
      await this.file.write([...rows, ...events.map(rowOf)]);
    });
  }

  async of(objectId: string): Promise<readonly LoggedRecord[]> {
    return (await this.all()).of(objectId);
  }

  /** Поля строк разбираются, когда спросят их объект. */
  async all(): Promise<RecordLog> {
    const rows = v.parse(Rows, await this.rows());
    const byObject = Map.groupBy(rows, objectOf);
    return {
      of: async (objectId) =>
        v.parse(RecordRows, byObject.get(objectId) ?? []).map(recordOf),
    };
  }

  /** Файла ещё нет — и строк нет. */
  private async rows(): Promise<unknown> {
    const raw = await this.file.read();
    return raw === undefined ? [] : raw;
  }
}
