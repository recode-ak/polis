import { CompanyDayAr, CompanyDayArDef } from '@polis/domain/reports';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { CompanyDayRepo } from './company-day.repo';

/** Фейк порта `CompanyDayRepo`; сверяет его тест настоящего хранилища. */
export class CompanyDayRepoFake
  extends MemoryRepo<CompanyDayAr, StateOf<typeof CompanyDayArDef>>
  implements CompanyDayRepo
{
  constructor() {
    super(CompanyDayArDef, CompanyDayAr.restore);
  }

  findById = async (companyId: string) => this.restored(companyId);
}
