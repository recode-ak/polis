import { ListPolisesUcDef, PolisErrors } from '@polis/domain/polis/contract';
import {
  CompanyWeekAr,
  DEFAULT_SUMMARY_TIME,
  DEFAULT_WEEK_TIME,
  GetWeekTimeUcDef,
  type ReportsModuleDef,
  type SummaryTime,
} from '@polis/domain/reports';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import { lineUp, type Polis } from '../../day-summary/day-places';
import type { ReportsDeps } from '../../reports.module';

type Input = ParsedInputOf<typeof GetWeekTimeUcDef>;
type Fetched = {
  readonly company: Polis;
  readonly week: CompanyWeekAr;
  /** Час и пояс итога дня: по ним кончается последний день недели. */
  readonly day: SummaryTime;
  readonly names: PeopleNames;
};

export class GetWeekTimeUc extends UseCaseFromDef<
  typeof GetWeekTimeUcDef,
  ReportsDeps,
  unknown,
  Identified,
  Fetched
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(GetWeekTimeUcDef, deps, module);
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
    const line = lineUp(polisId, polises.value);
    const company = line.find(({ kind }) => kind === 'company');
    if (!company) return PolisErrors.NOT_FOUND.err({ polisId });
    const { companyDayRepo, companyWeekRepo } = this.resolve;
    const day =
      (await companyDayRepo.findById(company.polisId))?.named ??
      DEFAULT_SUMMARY_TIME;
    const known = await companyWeekRepo.findById(company.polisId);
    const week = known
      ? ok(known)
      : CompanyWeekAr.create(company.polisId, this.now(), day);
    if (!week.ok) return week;
    const { named } = week.value;
    const userIds = named ? [named.by] : [];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const people = PeopleAnswer.names(res);
    if (!people.ok) return people;
    const { names } = people.value;
    return ok({ company, week: week.value, day, names });
  }

  protected async execute(
    _input: Input,
    { company: { polisId, name }, week, day, names }: Fetched,
  ) {
    const { named } = week;
    const { weekday, hour } = named ?? DEFAULT_WEEK_TIME;
    return ok({
      ...{ company: { polisId, name }, weekday, hour, timeZone: day.timeZone },
      ...(named && { named: { by: names.person(named.by), at: named.at } }),
      week: week.next(this.now(), day),
    });
  }
}
