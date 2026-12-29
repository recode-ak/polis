import type { CompanyWeekAr } from '@polis/domain/reports';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03); id — id компании. */
export type CompanyWeekRepo = Repository<CompanyWeekAr> & {
  /** Нет — расписания не называли и ни одной недели не начинали. */
  findById(companyId: string): Promise<CompanyWeekAr | undefined>;
};
