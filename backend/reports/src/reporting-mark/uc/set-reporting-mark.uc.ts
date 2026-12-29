import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  GetProjectUcDef,
  ListDealsUcDef,
} from '@polis/domain/projects/contract';
import {
  NearestMark,
  type PlaceRef,
  placeIdOf,
  ReportingMarkAr,
  type ReportsModuleDef,
  SetReportingMarkUcDef,
} from '@polis/domain/reports';
import { type Caller, type Identified, type OutputOf, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import { appOf, isAlone } from '../../report/report-writing';
import type { ReportsDeps } from '../../reports.module';

type Input = ParsedInputOf<typeof SetReportingMarkUcDef>;
type Loaded = {
  /** Куда встанет метка: цель или полис, и проект со своим полисом — он. */
  readonly place: PlaceRef;
  /** Кто управляет помечаемым. */
  readonly polis: OutputOf<typeof GetPolisUcDef>;
  /** Приложение, подписавшее запрос. */
  readonly app: string | undefined;
  readonly alone: boolean;
};
type Fetched = { readonly marks: NearestMark };

export class SetReportingMarkUc extends UseCaseFromDef<
  typeof SetReportingMarkUcDef,
  ReportsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(SetReportingMarkUcDef, deps, module);
  }

  protected async load(
    { polisId = '', goalId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    let place: PlaceRef = { polisId };
    if (goalId) {
      const input = { projectId: goalId };
      // biome-ignore lint/plugin: API-07 — кто управляет делом, нужно праву
      const deal = await this.call(GetProjectUcDef, input, caller, trace);
      if (!deal.ok) return deal;
      const { ownPolisId, polis } = deal.value;
      place = ownPolisId
        ? { polisId: ownPolisId }
        : { polisId: polis.polisId, goalId };
    }
    const asked = { polisId: place.polisId };
    // biome-ignore lint/plugin: API-07 — кто организатор полиса, нужно праву
    const polis = await this.call(GetPolisUcDef, asked, caller, trace);
    if (!polis.ok) return polis;
    const [app, alone] = [appOf(trace), isAlone(caller)];
    return ok({ place, polis: polis.value, app, alone });
  }

  /** Без человека — приложение-хозяин: то ли оно, говорит правило. */
  protected override checkPolicy(loaded: Loaded, caller: Caller<Identified>) {
    return loaded.alone && loaded.polis.ownerApp !== undefined
      ? ok()
      : super.checkPolicy(loaded, caller);
  }

  protected override async fetch(
    _input: Input,
    { place: { polisId } }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const deals = await this.call(ListDealsUcDef, { polisId }, caller, trace);
    if (!deals.ok) return deals;
    const records = await this.resolve.reportingMarkRepo.findAll();
    return ok({ marks: new NearestMark([], deals.value, records) });
  }

  protected async execute(
    { mark: said }: Input,
    { place, app, alone, marks }: Loaded & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const { reportingMarkRepo } = this.resolve;
    const mark = said ?? undefined;
    const known = marks.recordAt(place);
    if (known?.mark === mark) return ok({});
    const by = alone && app !== undefined ? { app } : this.subject(caller).uuid;
    const [uuid, now] = [placeIdOf(place), this.now()];
    if (known?.uuid === uuid) {
      const set = known.set(mark, by, now);
      if (!set.ok) return set;
      uow.register(known, reportingMarkRepo);
      return ok({});
    }
    const created = ReportingMarkAr.create({ uuid, mark }, by, now);
    if (!created.ok) return created;
    uow.register(created.value, reportingMarkRepo);
    return ok({});
  }
}
