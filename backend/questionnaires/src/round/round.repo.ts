import type { RoundAr } from '@polis/domain/questionnaires';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type RoundRepo = Repository<RoundAr> & {
  findById(uuid: string): Promise<RoundAr | undefined>;
  /** Круг, где стоит эта строка спрошенного: она бывает только в одном. */
  findByAsked(askedId: string): Promise<RoundAr | undefined>;
};
