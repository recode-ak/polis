import type { ReportAr } from '@polis/domain/reports';
import type { Repository } from 'dmg-core/app';

/**
 * Порт репозитория: принимает и возвращает Ar (API-03). Дни — ГГГГ-ММ-ДД,
 * включительно с обеих сторон; порядок — по дню, затем по мигу записи.
 */
export type ReportRepo = Repository<ReportAr> & {
  findById(uuid: string): Promise<ReportAr | undefined>;
  /** Каких нет, тех нет и в ответе; порядок не обещан. */
  findByIds(uuids: readonly string[]): Promise<ReportAr[]>;
  /** Отчёты полиса, и к нему самому, и к его целям. */
  findByPolis(polisId: string, from: string, to: string): Promise<ReportAr[]>;
  /** То же — нескольких полисов сразу. */
  findByPolises(
    polisIds: readonly string[],
    from: string,
    to: string,
  ): Promise<ReportAr[]>;
  /** Отчёты, где он назван целиком, во всех полисах; строка в общем — не то. */
  findByPerson(personId: string, from: string, to: string): Promise<ReportAr[]>;
  /** Отчёты цели, в каком бы полисе их ни записали. */
  findByGoal(goalId: string, from: string, to: string): Promise<ReportAr[]>;
  /** То же — нескольких целей сразу. */
  findByGoals(
    goalIds: readonly string[],
    from: string,
    to: string,
  ): Promise<ReportAr[]>;
};
