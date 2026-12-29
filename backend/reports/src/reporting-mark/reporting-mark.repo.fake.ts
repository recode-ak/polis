import { ReportingMarkAr, ReportingMarkArDef } from '@polis/domain/reports';
import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { ReportingMarkRepo } from './reporting-mark.repo';

/** Фейк порта `ReportingMarkRepo`; сверяет его тест настоящего хранилища. */
export class ReportingMarkRepoFake
  extends MemoryRepo<ReportingMarkAr, StateOf<typeof ReportingMarkArDef>>
  implements ReportingMarkRepo
{
  constructor() {
    super(ReportingMarkArDef, ReportingMarkAr.restore);
  }

  findAll = async () => this.where(() => true);
}
