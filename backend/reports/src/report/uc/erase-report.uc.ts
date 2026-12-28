import { EraseReportUcDef, type ReportsModuleDef } from '@polis/domain/reports';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ReportsDeps } from '../../reports.module';
import { type Amending, amending, isOwnReport } from '../report-amending';
import { isAlone } from '../report-writing';

type Input = ParsedInputOf<typeof EraseReportUcDef>;

export class EraseReportUc extends UseCaseFromDef<
  typeof EraseReportUcDef,
  ReportsDeps,
  Amending
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(EraseReportUcDef, deps, module);
  }

  protected async load(
    { reportId }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    return amending(this.resolve.reportRepo, reportId, trace);
  }

  /** Без человека — приложение, что записало; человека проверяет право. */
  protected override checkPolicy(loaded: Amending, caller: Caller<Identified>) {
    return isAlone(caller) && isOwnReport(loaded)
      ? ok()
      : super.checkPolicy(loaded, caller);
  }

  protected async execute(
    _input: Input,
    { report }: Amending,
    uow: UnitOfWork,
  ) {
    const res = report.erase(this.now());
    if (!res.ok) return res;
    uow.register(report, this.resolve.reportRepo);
    return ok({});
  }
}
