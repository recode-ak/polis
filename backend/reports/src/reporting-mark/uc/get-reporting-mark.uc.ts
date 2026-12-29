import { ListPolisesUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { ListDealsUcDef, ProjectErrors } from '@polis/domain/projects/contract';
import {
  type ActingMark,
  GetReportingMarkUcDef,
  NearestMark,
  type PlaceRef,
  type ReportsModuleDef,
} from '@polis/domain/reports';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import { lineUp } from '../../day-summary/day-places';
import type { ReportsDeps } from '../../reports.module';

type Input = ParsedInputOf<typeof GetReportingMarkUcDef>;
type Fetched = {
  readonly acting: ActingMark | undefined;
  /** Имена полисов и дел, где метка может стоять. */
  readonly places: ReadonlyMap<string, string>;
  readonly names: PeopleNames;
};

export class GetReportingMarkUc extends UseCaseFromDef<
  typeof GetReportingMarkUcDef,
  ReportsDeps,
  unknown,
  Identified,
  Fetched
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(GetReportingMarkUcDef, deps, module);
  }

  /** Чья метка ближе, видно только по ответам «Полиса» и «Проектов». */
  protected async load() {
    return ok({});
  }

  protected override async fetch(
    input: Input,
    _loaded: unknown,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const place = await this.place(input, caller, trace);
    if (!place.ok) return place;
    const { polisId } = place.value;
    const polises = await this.call(ListPolisesUcDef, {}, caller, trace);
    if (!polises.ok) return polises;
    const above = lineUp(polisId, polises.value);
    if (above.length === 0) return PolisErrors.NOT_FOUND.err({ polisId });
    // Внешняя цель могла стать полисом внутри этого, а вложенная — остаться.
    const inside = polises.value.filter(({ parentId }) => parentId === polisId);
    const line = [...above, ...inside];
    const polisIds = line.map((polis) => polis.polisId);
    const deals = await this.call(ListDealsUcDef, { polisIds }, caller, trace);
    if (!deals.ok) return deals;

    const records = await this.resolve.reportingMarkRepo.findAll();
    const nearest = new NearestMark(line, deals.value, records);
    const acting = nearest.of(place.value);
    const by = acting?.record.said.by;
    const userIds = by ? [by] : [];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const people = PeopleAnswer.names(res);
    if (!people.ok) return people;
    const places = new Map([
      ...line.map((polis) => [polis.polisId, polis.name] as const),
      ...deals.value.map((deal) => [deal.projectId, deal.name] as const),
    ]);
    return ok({ acting, places, names: people.value.names });
  }

  protected async execute(_input: Input, { acting, places, names }: Fetched) {
    if (!acting?.record.mark) return ok({});
    const { record, at: place } = acting;
    const { polisId, goalId } = place;
    const { by, app, at } = record.said;
    const nameOf = (id: string) => places.get(id) ?? '';
    return ok({
      active: {
        ...{ mark: record.mark, polis: { polisId, name: nameOf(polisId) } },
        ...(goalId && { goal: { projectId: goalId, name: nameOf(goalId) } }),
        ...(by && { by: names.person(by) }),
        ...{ app, at },
      },
    });
  }

  /** Где стоит названное дело; проект со своим полисом — это его полис. */
  private async place(
    { polisId = '', goalId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    if (!goalId) return ok<PlaceRef>({ polisId });
    const asked = { projectIds: [goalId] };
    const deals = await this.call(ListDealsUcDef, asked, caller, trace);
    if (!deals.ok) return deals;
    const [deal] = deals.value;
    return deal
      ? ok<PlaceRef>({ polisId: deal.polisId, goalId })
      : ProjectErrors.NOT_FOUND.err({ projectId: goalId });
  }
}
