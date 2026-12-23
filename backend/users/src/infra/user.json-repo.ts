import { UserAr, UserArDef } from '@polis/domain/users';
import { JsonFile, type StoredRecord, VersionedRepository } from 'dmg-core/app';
import * as v from 'valibot';
import type { UserRepo } from '../user/user.repo';

const Rows = v.array(UserArDef.state);

/**
 * Люди в JSON-файле: массив снапшотов, пока его правят руками. Разбирает
 * схема Def, поэтому испорченная запись — отказ, а не пропуск; запись — под
 * замком базы, файл — через `JsonFile`.
 */
export class UserJsonRepo
  extends VersionedRepository<UserAr>
  implements UserRepo
{
  readonly aggregate = UserArDef;
  private readonly file: JsonFile;

  constructor(filePath: string) {
    super();
    this.file = new JsonFile(filePath);
  }

  async findById(uuid: string): Promise<UserAr | undefined> {
    const row = (await this.rows()).find((r) => r.uuid === uuid);
    return row && UserAr.restore(row);
  }

  async findMany(uuids: readonly string[]): Promise<UserAr[]> {
    const rows = await this.rows();
    return rows.filter((r) => uuids.includes(r.uuid)).map(UserAr.restore);
  }

  protected async stored(uuid: string): Promise<StoredRecord | undefined> {
    return (await this.rows()).find((r) => r.uuid === uuid);
  }

  protected async write(ar: UserAr): Promise<void> {
    const next = (await this.rows()).filter((r) => r.uuid !== ar.uuid);
    next.push(ar.snapshot());
    await this.file.write(next);
  }

  private async rows() {
    const raw = await this.file.read();
    return raw === undefined ? [] : v.parse(Rows, raw);
  }
}
