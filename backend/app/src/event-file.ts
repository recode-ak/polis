import { type EventEnvelope, JsonFile, Lock, type Outbox } from 'dmg-core/app';
import * as v from 'valibot';

const Rows = v.array(v.unknown());

/** Где лежат строки: файл или, без сервиса, память. */
type RowsFile = Pick<JsonFile, 'read' | 'write'>;

/**
 * Строка файла: чьё событие, какое и что в нём. Причина и сквозной id
 * остаются в журнале операций — там событие ищут по `uuid`.
 */
function rowOf({ eventId, aggregateId, name, payload }: EventEnvelope) {
  // Поля события описывает его Def, конверт их типа не знает.
  const fields = payload as object;
  return { uuid: eventId, objectId: aggregateId, event: name, ...fields };
}

/**
 * События всех модулей в одном JSON-файле, новые в конце: его читают и правят
 * руками, как соседние. Только хранит — шину за ним ставит сборка. Пишет по
 * одному, но в пределах процесса: разные процессы разводит замок каталога
 * (D-PL-29).
 */
export class EventFile implements Outbox {
  private readonly lock = new Lock();
  private readonly file: RowsFile;

  constructor(file: string | RowsFile) {
    this.file = typeof file === 'string' ? new JsonFile(file) : file;
  }

  put(envelopes: readonly EventEnvelope[]): Promise<void> {
    return this.lock.run(async () => {
      const raw = await this.file.read();
      const rows = raw === undefined ? [] : v.parse(Rows, raw);
      await this.file.write([...rows, ...envelopes.map(rowOf)]);
    });
  }
}
