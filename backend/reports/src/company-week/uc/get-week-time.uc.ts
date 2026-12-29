import { ListPolisesUcDef, PolisErrors } from '@polis/domain/polis/contract';
import {
  type CompanyWeekAr,
  DEFAULT_WEEK_TIME,
  GetWeekTimeUcDef,
  type ReportsModuleDef,
  type SummaryTime,
} from '@polis/domain/reports';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import { companyOf, type Polis } from '../../day-summary/day-places';
import type { ReportsDeps } from '../../reports.module';
import { knownWeek } from '../known-week';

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
    const company = companyOf(polisId, polises.value);
    if (!company) return PolisErrors.NOT_FOUND.err({ polisId });
    const known = await knownWeek(this.resolve, company.polisId, this.now());
    if (!known.ok) return known;
    const { named } = known.value.week;
    const userIds = named ? [named.by] : [];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const people = PeopleAnswer.names(res);
    if (!people.ok) return people;
    const { names } = people.value;
    return ok({ company, ...known.value, names });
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
