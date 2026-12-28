import type { AnyAggregateDef } from 'dmg-core';
import {
  JsonFile,
  Lock,
  type StoredRecord,
  VersionConflict,
  type Versioned,
} from 'dmg-core/app';

/** Где лежат строки: файл или, без сервиса, память. */
export type RowsFile = Pick<JsonFile, 'read' | 'write'>;

type Row = StoredRecord & { readonly uuid: string };

/**
 * Файл строк одного хранилища: читает их и пишет пачкой. Строки разбирает
 * хранилище, `parse`: незнакомое поле — отказ, а не стирание.
 */
export class JsonRows<R extends Row> {
  /** Прочесть, сверить версии и записать — без чужой записи посередине. */
  private readonly lock = new Lock();
  private readonly file: RowsFile;

  constructor(
    file: string | RowsFile,
    private readonly aggregate: AnyAggregateDef,
    private readonly parse: (raw: unknown) => readonly R[],
  ) {
    this.file = typeof file === 'string' ? new JsonFile(file) : file;
  }

  async read(): Promise<readonly R[]> {
    const raw = await this.file.read();
    return raw === undefined ? [] : this.parse(raw);
  }

  /** Сверяет все версии до записи; файл читает и пишет один раз. */
  saveAll(all: readonly (Versioned & { snapshot(): R })[]): Promise<void> {
    return this.lock.run(async () => {
      const rows = new Map((await this.read()).map((r) => [r.uuid, r]));
      for (const one of all) {
        const { uuid, storedVersion } = one;
        const row = rows.get(uuid);
        // У нового нет ни строки, ни версии.
        if ((row && (row.version ?? 0)) !== storedVersion) {
          throw new VersionConflict(this.aggregate, uuid);
        }
        // Изменённая встаёт последней.
        rows.delete(uuid);
        rows.set(uuid, one.snapshot());
      }
      await this.file.write([...rows.values()]);
    });
  }
}
