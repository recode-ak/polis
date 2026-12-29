import { CompanyWeekAr, CompanyWeekArDef } from '@polis/domain/reports';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { CompanyWeekRepo } from './company-week.repo';

/** Фейк порта `CompanyWeekRepo`; сверяет его тест настоящего хранилища. */
export class CompanyWeekRepoFake
  extends MemoryRepo<CompanyWeekAr, StateOf<typeof CompanyWeekArDef>>
  implements CompanyWeekRepo
{
  constructor() {
    super(CompanyWeekArDef, CompanyWeekAr.restore);
  }

  findById = async (companyId: string) => this.restored(companyId);
}
