import { GetPolisUcDef } from '@polis/domain/polis/contract';
import { GetProjectUcDef } from '@polis/domain/projects/contract';
import {
  RecordAppReportUcDef,
  ReportAr,
  type ReportsModuleDef,
} from '@polis/domain/reports';
import {
  type Caller,
  CoreErrors,
  type Identified,
  type OutputOf,
  ok,
} from 'dmg-core';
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
  isAlone,
  isRepeat,
  placeOf,
} from '../report-writing';

type Input = ParsedInputOf<typeof RecordAppReportUcDef>;
type Loaded = {
  readonly polis: OutputOf<typeof GetPolisUcDef>;
  /** Приложение, подписавшее запрос. */
  readonly app: string | undefined;
};

const denied = () =>
  CoreErrors.ACCESS_DENIED.err({
    rule: 'ownerAlone',
    denyMessage:
      'Отчёт от имени приложения пишет только приложение, которое ведёт полис, — само, без человека и со своей подписью. Человек о себе — writeReport.',
  });

export class RecordAppReportUc extends UseCaseFromDef<
  typeof RecordAppReportUcDef,
  ReportsDeps,
  Loaded,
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

  protected override checkPolicy(
    { polis: { ownerApp }, app }: Loaded,
    caller: Caller<Identified>,
  ) {
    const isOwner = app !== undefined && app === ownerApp;
    return isOwner && isAlone(caller) ? ok() : denied();
  }

  protected override async fetch(
    { reportId, ...content }: Input,
    { polis, app }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    if (app === undefined) return denied();
    const draft = { said: { uuid: reportId, ...content }, by: { app } };
    const repeat = await isRepeat(this.resolve.reportRepo, draft);
    if (!repeat.ok) return repeat;
    if (repeat.value) return ok<Fetched>({ ...draft, place: undefined });
    const place = await placeOf(draft.said, polis, this.now(), (projectId) =>
      this.call(GetProjectUcDef, { projectId }, caller, trace),
    );
    return place.ok ? ok<Fetched>({ ...draft, place: place.value }) : place;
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
