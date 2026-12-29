import type { WeekReportAr } from '@polis/domain/reports';
import type { Repository } from 'dmg-core/app';

/**
 * Порт репозитория присланных недель. Дни — ГГГГ-ММ-ДД, включительно с обеих
 * сторон, и сверяют с ними последний день недели; порядок — по нему, затем по
 * мигу записи.
 */
export type WeekReportRepo = Repository<WeekReportAr> & {
  findById(uuid: string): Promise<WeekReportAr | undefined>;
  /** Недели этих полисов, и о них самих, и об их целях. */
  findByPolises(
    polisIds: readonly string[],
    from: string,
    to: string,
  ): Promise<WeekReportAr[]>;
  /** Недели этих целей, в каком бы полисе их ни записали. */
  findByGoals(
    goalIds: readonly string[],
    from: string,
    to: string,
  ): Promise<WeekReportAr[]>;
};
