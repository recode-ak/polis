import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import { GetProjectUcDef } from '@polis/domain/projects/contract';
import {
  PolisPeople,
  ReportAr,
  type ReportsModuleDef,
  WriteReportUcDef,
} from '@polis/domain/reports';
import { isLedFrom } from '@polis/kernel';
import { type Caller, type Identified, type OutputOf, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ReportsDeps } from '../../reports.module';
import { appOf, type Fetched, isRepeat, placeOf } from '../report-writing';

type Input = ParsedInputOf<typeof WriteReportUcDef>;
type Loaded = {
  readonly polis: OutputOf<typeof GetPolisUcDef>;
  readonly people: PolisPeople;
};

export class WriteReportUc extends UseCaseFromDef<
  typeof WriteReportUcDef,
  ReportsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(WriteReportUcDef, deps, module);
  }

  protected async load(
    { polisId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const input = { polisId };
    // biome-ignore lint/plugin: API-07 — кто член полиса, нужно праву
    const polis = await this.call(GetPolisUcDef, input, caller, trace);
    if (!polis.ok) return polis;
    // biome-ignore lint/plugin: API-07 — кто участник полиса, нужно праву
    const res = await this.call(GetParticipantsUcDef, input, caller, trace);
    if (!res.ok) return res;
    const { members } = polis.value;
    const people = new PolisPeople(members, res.value.participants);
    return ok({ polis: polis.value, people });
  }

  /**
   * Хозяина сверяет здесь, а не правилом: ответ о нём — после повтора, но
   * раньше ответа о цели, а правила ждут и её.
   */
  protected override async fetch(
    { reportId, ...content }: Input,
    { polis }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const by = this.subject(caller).uuid;
    const { reportRepo, weekReportRepo } = this.resolve;
    const draft = { said: { uuid: reportId, ...content, personId: by }, by };
    const repeat = await isRepeat(draft, reportRepo, weekReportRepo);
    if (!repeat.ok) return repeat;
    if (repeat.value) return ok<Fetched>({ ...draft, place: undefined });
    const { ownerApp } = polis;
    if (ownerApp !== undefined && !isLedFrom(ownerApp, appOf(trace))) {
      return PolisErrors.OWNER_APP_OTHER.err({ ownerApp });
    }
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
