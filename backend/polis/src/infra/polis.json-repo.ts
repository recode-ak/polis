import { PolisAr, PolisArDef } from '@polis/domain/polis';
import { JsonFile, type StoredRecord, VersionedRepository } from 'dmg-core/app';
import * as v from 'valibot';
import type { PolisRepo } from '../polis/polis.repo';

const Rows = v.array(PolisArDef.state);

/** Где лежат строки: файл или, без сервиса, память. */
type RowsFile = Pick<JsonFile, 'read' | 'write'>;

/**
 * Компании в JSON-файле: массив снапшотов, история — рядом, в событиях.
 * Разбирает схема Def: незнакомое поле — отказ, а не стирание. Замок базы
 * действует в одном процессе, поэтому действия по одному пускает корень сборки
 * (D-PL-29).
 */
export class PolisJsonRepo
  extends VersionedRepository<PolisAr>
  implements PolisRepo
{
  readonly aggregate = PolisArDef;
  private readonly file: RowsFile;

  constructor(file: string | RowsFile) {
    super();
    this.file = typeof file === 'string' ? new JsonFile(file) : file;
  }

  async findById(uuid: string): Promise<PolisAr | undefined> {
    const row = (await this.rows()).find((r) => r.uuid === uuid);
    return row && PolisAr.restore(row);
  }

  async findAll(): Promise<PolisAr[]> {
    return (await this.rows()).map(PolisAr.restore);
  }

  async findByName(name: string): Promise<PolisAr | undefined> {
    return (await this.findAll()).find(
      (polis) => polis.parentId === undefined && polis.hasHeldName(name),
    );
  }

  protected async stored(uuid: string): Promise<StoredRecord | undefined> {
    return (await this.rows()).find((r) => r.uuid === uuid);
  }

  protected async write(ar: PolisAr): Promise<void> {
    const next = (await this.rows()).filter((r) => r.uuid !== ar.uuid);
    next.push(ar.snapshot());
    await this.file.write(next);
  }

  private async rows() {
    const raw = await this.file.read();
    return raw === undefined ? [] : v.parse(Rows, raw);
  }
}
