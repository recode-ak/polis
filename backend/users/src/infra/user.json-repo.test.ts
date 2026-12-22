import { UserAr, type UserArDef } from '@polis/domain/users';
import type { StateOf } from 'dmg-core';
import { RepoContract, testUuid } from 'dmg-core/testing';
import type { UserRepo } from '../user/user.repo';
import { UserRepoFake } from '../user/user.repo.fake';
import { UserJsonRepo } from './user.json-repo';

type UserRow = StateOf<typeof UserArDef>;

const T0 = Date.UTC(2026, 11, 23);
const [U1, U2, U3] = [testUuid(1), testUuid(2), testUuid(3)];

const row = (uuid: string): UserRow => ({
  uuid,
  name: 'Вера',
  createdAt: T0,
  updatedAt: T0,
  version: 0,
});

new RepoContract<UserAr, UserRow, UserRepo>({
  name: 'UserJsonRepo',
  real: (path) => new UserJsonRepo(path),
  fake: () => new UserRepoFake(),
  sample: row,
  restore: UserAr.restore,
  queries: [
    {
      name: 'findMany: названные, а не все; незнакомый пропущен',
      rows: [row(U1), row(U2), row(U3)],
      ask: (repo) => repo.findMany([U1, U3, testUuid(9)]),
      expect: [U1, U3],
    },
  ],
}).describe();
