import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  CompanyWeekAr,
  DEFAULT_SUMMARY_TIME,
  type ReportsModuleDef,
  SetWeekTimeUcDef,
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

type Input = ParsedInputOf<typeof SetWeekTimeUcDef>;
type Loaded = {
  readonly polis: OutputOf<typeof GetPolisUcDef>;
  readonly app: string | undefined;
};

export class SetWeekTimeUc extends UseCaseFromDef<
  typeof SetWeekTimeUcDef,
  ReportsDeps,
  Loaded,
  Identified
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(SetWeekTimeUcDef, deps, module);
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
    { polisId, time }: Input,
    _loaded: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const { companyDayRepo, companyWeekRepo } = this.resolve;
    const now = this.now();
    const day =
      (await companyDayRepo.findById(polisId))?.named ?? DEFAULT_SUMMARY_TIME;
    const known = await companyWeekRepo.findById(polisId);
    const week = known ? ok(known) : CompanyWeekAr.create(polisId, now, day);
    if (!week.ok) return week;
    const by = this.subject(caller).uuid;
    const set = week.value.setTime(time ?? undefined, by, now, day);
    if (!set.ok) return set;
    uow.register(week.value, companyWeekRepo);
    return ok({ week: week.value.next(now, day) });
  }
}
