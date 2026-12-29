import {
  type ReportsModuleDef,
  ReviseReportUcDef,
} from '@polis/domain/reports';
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

type Input = ParsedInputOf<typeof ReviseReportUcDef>;

export class ReviseReportUc extends UseCaseFromDef<
  typeof ReviseReportUcDef,
  ReportsDeps,
  Amending
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(ReviseReportUcDef, deps, module);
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
    { text, people, minutes }: Input,
    { report }: Amending,
    uow: UnitOfWork,
  ) {
    const res = report.revise({ text, people, minutes }, this.now());
    if (!res.ok) return res;
    uow.register(report, this.resolve.reportRepo);
    return ok({});
  }
}
