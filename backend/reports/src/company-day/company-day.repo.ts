import type { CompanyDayAr } from '@polis/domain/reports';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03); id — id компании. */
export type CompanyDayRepo = Repository<CompanyDayAr> & {
  /** Нет — компания часа не называла. */
  findById(companyId: string): Promise<CompanyDayAr | undefined>;
};
