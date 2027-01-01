import type { WeekSummaryAr } from '@polis/domain/reports';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type WeekSummaryRepo = Repository<WeekSummaryAr> & {
  findById(uuid: string): Promise<WeekSummaryAr | undefined>;
  /** Каких нет, тех нет и в ответе; порядок не обещан. */
  findByIds(uuids: readonly string[]): Promise<WeekSummaryAr[]>;
  /**
   * Недели этих полисов и целей, стоявших в них при сборке, чей последний день
   * — с `from` по `to`, ГГГГ-ММ-ДД, включительно; по нему и по порядку.
   */
  findByPolises(
    polisIds: readonly string[],
    from: string,
    to: string,
  ): Promise<WeekSummaryAr[]>;
  /** То же о целях, в каком бы полисе они ни стояли. */
  findByGoals(
    goalIds: readonly string[],
    from: string,
    to: string,
  ): Promise<WeekSummaryAr[]>;
  /**
   * По последней неделе каждого из этих полисов и целей, что кончилась раньше
   * дня `before`, мимо тихих: в них ничего не двигалось; неделя полиса — о нём
   * самом, без целей в нём.
   */
  findLatest(
    polisIds: readonly string[],
    goalIds: readonly string[],
    before: string,
  ): Promise<WeekSummaryAr[]>;
};
