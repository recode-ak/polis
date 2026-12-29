import { GetPolisUcDef } from '@polis/domain/polis/contract';
import { GetProjectUcDef } from '@polis/domain/projects/contract';
import {
  type CreateWeekReport,
  RecordAppWeekUcDef,
  type ReportsModuleDef,
  type WeekPlace,
  WeekReportAr,
} from '@polis/domain/reports';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import {
  appOf,
  isRepeat,
  type OwnerApp,
  ownerAlone,
  ownerDenied,
  placeOf,
} from '../../report/report-writing';
import type { ReportsDeps } from '../../reports.module';

type Input = ParsedInputOf<typeof RecordAppWeekUcDef>;
type Fetched = {
  readonly said: CreateWeekReport;
  readonly by: { readonly app: string };
  /** Нет места — это повтор записанного. */
  readonly place: WeekPlace | undefined;
};

export class RecordAppWeekUc extends UseCaseFromDef<
  typeof RecordAppWeekUcDef,
  ReportsDeps,
  OwnerApp,
  Identified,
  Fetched
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(RecordAppWeekUcDef, deps, module);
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
    const { weekReportRepo, reportRepo } = this.resolve;
    const draft = { said: { uuid: reportId, ...content }, by: { app } };
    const repeat = await isRepeat(draft, weekReportRepo, reportRepo);
    if (!repeat.ok) return repeat;
    if (repeat.value) return ok<Fetched>({ ...draft, place: undefined });
    const place = await placeOf(draft.said, polis, this.now(), (projectId) =>
      this.call(GetProjectUcDef, { projectId }, caller, trace),
    );
    if (!place.ok) return place;
    const { from, to } = content;
    return ok<Fetched>({ ...draft, place: { ...place.value, from, to } });
  }

  protected async execute(
    _input: Input,
    { said, by, place }: Fetched,
    uow: UnitOfWork,
  ) {
    if (!place) return ok({ recorded: false });
    const week = WeekReportAr.create(said, by, this.now());
    if (!week.ok) return week;
    uow.register(week.value, this.resolve.weekReportRepo);
    return ok({ recorded: true });
  }
}
