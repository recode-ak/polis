import type { DaySummaryAr } from '@polis/domain/reports';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type DaySummaryRepo = Repository<DaySummaryAr> & {
  findById(uuid: string): Promise<DaySummaryAr | undefined>;
  /** Каких нет, тех нет и в ответе; порядок не обещан. */
  findByIds(uuids: readonly string[]): Promise<DaySummaryAr[]>;
  /** Последний итог самого полиса, не его целей. */
  findLastOfPolis(polisId: string): Promise<DaySummaryAr | undefined>;
  /**
   * Итоги полиса и целей, стоявших в нём при сборке. Дни здесь и ниже —
   * ГГГГ-ММ-ДД, включительно с обеих сторон; порядок не обещан.
   */
  findByPolis(
    polisId: string,
    from: string,
    to: string,
  ): Promise<DaySummaryAr[]>;
  /** Итоги цели, в каком бы полисе она ни стояла. */
  findByGoal(goalId: string, from: string, to: string): Promise<DaySummaryAr[]>;
};
