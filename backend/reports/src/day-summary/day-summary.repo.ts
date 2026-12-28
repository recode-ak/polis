import type { DaySummaryAr } from '@polis/domain/reports';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type DaySummaryRepo = Repository<DaySummaryAr> & {
  /** Каких нет, тех нет и в ответе; порядок не обещан. */
  findByIds(uuids: readonly string[]): Promise<DaySummaryAr[]>;
  /** Последний итог самого полиса, не его целей. */
  findLastOfPolis(polisId: string): Promise<DaySummaryAr | undefined>;
};
