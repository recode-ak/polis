import { UserAr, UserArDef } from '@polis/domain/users';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { UserRepo } from './user.repo';

/** Фейк порта `UserRepo` для тестов UC; выборки сверяет `RepoContract`. */
export class UserRepoFake
  extends MemoryRepo<UserAr, StateOf<typeof UserArDef>>
  implements UserRepo
{
  constructor() {
    super(UserArDef, UserAr.restore);
  }

  findById = async (uuid: string) => this.restored(uuid);
  findMany = async (uuids: readonly string[]) =>
    this.where((row) => uuids.includes(row.uuid));
}
