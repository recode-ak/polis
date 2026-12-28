import { ListPolisesUcDef, PolisErrors } from '@polis/domain/polis/contract';
import {
  type CompanyDayAr,
  DEFAULT_SUMMARY_TIME,
  GetSummaryTimeUcDef,
  nextBoundary,
  type ReportsModuleDef,
} from '@polis/domain/reports';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, type OutputOf, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ReportsDeps } from '../../reports.module';

type Input = ParsedInputOf<typeof GetSummaryTimeUcDef>;
type Polis = OutputOf<typeof ListPolisesUcDef>[number];
type Fetched = {
  readonly company: Polis;
  /** Нет — компания часа не называла. */
  readonly named: CompanyDayAr['named'] | undefined;
  readonly names: PeopleNames;
};

/** Ближайшая компания вверх, считая сам полис; полиса нет — её тоже. */
function companyOf(polises: readonly Polis[], polisId: string) {
  const byId = new Map(polises.map((polis) => [polis.polisId, polis]));
  let polis = byId.get(polisId);
  while (polis && polis.kind !== 'company') {
    polis = byId.get(polis.parentId ?? '');
  }
  return polis;
}

export class GetSummaryTimeUc extends UseCaseFromDef<
  typeof GetSummaryTimeUcDef,
  ReportsDeps,
  unknown,
  Identified,
  Fetched
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(GetSummaryTimeUcDef, deps, module);
  }

  /** Чья запись нужна, видно только по ответу «Полиса». */
  protected async load() {
    return ok({});
  }

  protected override async fetch(
    { polisId }: Input,
    _loaded: unknown,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const polises = await this.call(ListPolisesUcDef, {}, caller, trace);
    if (!polises.ok) return polises;
    const company = companyOf(polises.value, polisId);
    if (!company) return PolisErrors.NOT_FOUND.err({ polisId });
    const { companyDayRepo } = this.resolve;
    const named = (await companyDayRepo.findById(company.polisId))?.named;
    const userIds = named ? [named.by] : [];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const people = PeopleAnswer.names(res);
    if (!people.ok) return people;
    return ok({ company, named, names: people.value.names });
  }

  protected async execute(
    _input: Input,
    { company: { polisId, name }, named, names }: Fetched,
  ) {
    const { hour, timeZone } = named ?? DEFAULT_SUMMARY_TIME;
    return ok({
      ...{ company: { polisId, name }, hour, timeZone },
      ...(named && { named: { by: names.person(named.by), at: named.at } }),
      next: nextBoundary(this.now(), { hour, timeZone }),
    });
  }
}
