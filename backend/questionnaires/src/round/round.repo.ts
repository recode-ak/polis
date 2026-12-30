import type { RoundAr } from '@polis/domain/questionnaires';
import type { Timestamp } from 'dmg-core';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type RoundRepo = Repository<RoundAr> & {
  findById(uuid: string): Promise<RoundAr | undefined>;
  /** Круг, где стоит эта строка спрошенного: она бывает только в одном. */
  findByAsked(askedId: string): Promise<RoundAr | undefined>;
  /**
   * Круги, которым нужен прогон: срок вышел, а конец не записан, или отстала
   * задача. Порядок не обещан.
   */
  findUnsettled(at: Timestamp): Promise<RoundAr[]>;
  /** Круги приложения, открытые в этот миг, от ранних. */
  findOpenOf(app: string, at: Timestamp): Promise<RoundAr[]>;
};
