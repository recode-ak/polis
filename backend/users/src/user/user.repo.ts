import type { UserAr } from '@polis/domain/users';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type UserRepo = Repository<UserAr> & {
  findById(uuid: string): Promise<UserAr | undefined>;
  /** Люди с этими идентификаторами; незнакомые пропущены. */
  findMany(uuids: readonly string[]): Promise<UserAr[]>;
};
