import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  CompanyDayAr,
  type ReportsModuleDef,
  SetSummaryTimeUcDef,
} from '@polis/domain/reports';
import { type Caller, type Identified, type OutputOf, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import { appOf } from '../../report/report-writing';
import type { ReportsDeps } from '../../reports.module';

type Input = ParsedInputOf<typeof SetSummaryTimeUcDef>;
type Loaded = {
  readonly polis: OutputOf<typeof GetPolisUcDef>;
  readonly app: string | undefined;
};

export class SetSummaryTimeUc extends UseCaseFromDef<
  typeof SetSummaryTimeUcDef,
  ReportsDeps,
  Loaded,
  Identified
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(SetSummaryTimeUcDef, deps, module);
  }

  protected async load(
    { polisId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    // biome-ignore lint/plugin: API-07 — кто организатор компании, нужно праву
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    if (!polis.ok) return polis;
    return ok({ polis: polis.value, app: appOf(trace) });
  }

  protected async execute(
    { polisId, hour, timeZone }: Input,
    _loaded: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const { companyDayRepo } = this.resolve;
    const now = this.now();
    const known = await companyDayRepo.findById(polisId);
    const day = known ? ok(known) : CompanyDayAr.create(polisId, now);
    if (!day.ok) return day;
    const by = this.subject(caller).uuid;
    const set = day.value.setTime({ hour, timeZone }, by, now);
    if (!set.ok) return set;
    uow.register(day.value, companyDayRepo);
    return ok({});
  }
}
