import { GetPolisUcDef } from '@polis/domain/polis/contract';
import { GetProjectUcDef } from '@polis/domain/projects/contract';
import {
  RecordAppReportUcDef,
  ReportAr,
  type ReportsModuleDef,
} from '@polis/domain/reports';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ReportsDeps } from '../../reports.module';
import {
  appOf,
  type Fetched,
  isRepeat,
  type OwnerApp,
  ownerAlone,
  ownerDenied,
  placeOf,
} from '../report-writing';

type Input = ParsedInputOf<typeof RecordAppReportUcDef>;

export class RecordAppReportUc extends UseCaseFromDef<
  typeof RecordAppReportUcDef,
  ReportsDeps,
  OwnerApp,
  Identified,
  Fetched
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(RecordAppReportUcDef, deps, module);
  }

  protected async load(
    { polisId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    // biome-ignore lint/plugin: API-07 — кто ведёт полис, нужно праву
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    if (!polis.ok) return polis;
    return ok({ polis: polis.value, app: appOf(trace) });
  }

  protected override checkPolicy(loaded: OwnerApp, caller: Caller<Identified>) {
    return ownerAlone(loaded, caller);
  }

  protected override async fetch(
    { reportId, ...content }: Input,
    { polis, app }: OwnerApp,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    if (app === undefined) return ownerDenied();
    const { reportRepo, weekReportRepo } = this.resolve;
    const draft = { said: { uuid: reportId, ...content }, by: { app } };
    const repeat = await isRepeat(draft, reportRepo, weekReportRepo);
    if (!repeat.ok) return repeat;
    if (repeat.value) return ok<Fetched>({ ...draft, place: undefined });
    const place = await placeOf(draft.said, polis, this.now(), (projectId) =>
      this.call(GetProjectUcDef, { projectId }, caller, trace),
    );
    if (!place.ok) return place;
    const { day } = content;
    return ok<Fetched>({ ...draft, place: { ...place.value, day } });
  }

  protected async execute(
    _input: Input,
    { said, by, place }: Fetched,
    uow: UnitOfWork,
  ) {
    if (!place) return ok({ recorded: false });
    const report = ReportAr.create(said, by, this.now());
    if (!report.ok) return report;
    uow.register(report.value, this.resolve.reportRepo);
    return ok({ recorded: true });
  }
}
