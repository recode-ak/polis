import type { ActivityAr } from '@polis/domain/activities';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type ActivityRepo = Repository<ActivityAr> & {
  findById(uuid: string): Promise<ActivityAr | undefined>;
};
