import { ListDoneWorkUcDef } from '@polis/domain/labor/contract';
import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  ListDealsUcDef,
  ListDoneTasksUcDef,
} from '@polis/domain/projects/contract';
import {
  ListReportsUcDef,
  type ReportAr,
  type ReportsModuleDef,
} from '@polis/domain/reports';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import { type Ask, readEntries } from '../../day-summary/day-entries';
import { peopleNames } from '../../day-summary/standing-now';
import type { ReportsDeps } from '../../reports.module';
import { insideOf, namesOf, whoseInside } from '../place-inside';
import {
  around,
  type BareEntry,
  byDay,
  type Deal,
  entriesOfDone,
  entryOfReport,
  entryView,
  type PlaceNames,
  peopleIn,
} from '../report-entries';

type Input = ParsedInputOf<typeof ListReportsUcDef>;
type Loaded = { readonly reports: readonly ReportAr[] };
type Fetched = {
  readonly entries: readonly BareEntry[];
  readonly places: PlaceNames;
  readonly names: PeopleNames;
};

export class ListReportsUc extends UseCaseFromDef<
  typeof ListReportsUcDef,
  ReportsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(ListReportsUcDef, deps, module);
  }

  protected async load({ goalId, polisId = '', inside, from, to }: Input) {
    // Чьи записи внутри, видно только по ответам соседей.
    if (inside) return ok({ reports: [] });
    const { reportRepo } = this.resolve;
    const reports = goalId
      ? await reportRepo.findByGoal(goalId, from, to)
      : await reportRepo.findByPolis(polisId, from, to);
    return ok({ reports });
  }

  protected override async fetch(
    input: Input,
    { reports }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const { goalId, polisId, from, to, timeZone } = input;
    if (input.inside) {
      return this.inside(input, (def, about) =>
        this.call(def, about, caller, trace),
      );
    }
    const period = around(from, to);
    // Он же отказывает незнакомым цели и полису.
    const asked = { goalId, polisId, ...period };
    const tasks = await this.call(ListDoneTasksUcDef, asked, caller, trace);
    if (!tasks.ok) return tasks;
    const own = goalId ? { projectIds: [goalId] } : { polisId };
    const deals = await this.call(ListDealsUcDef, own, caller, trace);
    if (!deals.ok) return deals;
    const worked = await this.worked(deals.value, period, caller, trace);
    if (!worked.ok) return worked;

    const done = entriesOfDone(
      { tasks: tasks.value, works: worked.value, deals: deals.value },
      timeZone,
    ).filter(({ day }) => day >= from && day <= to);
    const entries = [...reports.map(entryOfReport), ...done].toSorted(byDay);

    const places = await this.places(entries, deals.value, caller, trace);
    if (!places.ok) return places;
    const userIds = [...new Set(entries.flatMap(peopleIn))];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    const { names } = named.value;
    return ok({ entries, places: places.value, names });
  }

  /** То же место со всем, что внутри. */
  private async inside(input: Input, ask: Ask) {
    const inside = await insideOf(ask, input);
    if (!inside.ok) return inside;
    const { reportRepo } = this.resolve;
    const { from, to, timeZone } = input;
    const found = await readEntries(
      { ask, reportRepo },
      whoseInside(inside.value),
      { days: { from, to }, moments: around(from, to), timeZone },
    );
    if (!found.ok) return found;
    const entries = found.value
      .filter(({ day }) => day >= from && day <= to)
      .toSorted(byDay);
    const people = await peopleNames(ask, entries.flatMap(peopleIn));
    if (!people.ok) return people;
    const { names } = people.value;
    return ok({ entries, places: namesOf(inside.value.world), names });
  }

  /** Работа по этим делам. */
  private async worked(
    deals: readonly Deal[],
    period: ReturnType<typeof around>,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    if (deals.length === 0) return ok([]);
    const projectIds = deals.map(({ projectId }) => projectId);
    const input = { projectIds, ...period };
    return this.call(ListDoneWorkUcDef, input, caller, trace);
  }

  /**
   * Имена полисов и дел. Дел в полисе бывают сотни: их имена — одним ответом,
   * и ещё одним — тех, что управляются уже не отсюда.
   */
  private async places(
    entries: readonly BareEntry[],
    deals: readonly Deal[],
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const places = new Map(deals.map((deal) => [deal.projectId, deal.name]));
    for (const polisId of new Set(entries.map((entry) => entry.polisId))) {
      const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
      if (!polis.ok) return polis;
      places.set(polisId, polis.value.name);
    }
    const goalIds = new Set(entries.flatMap(({ goalId }) => goalId ?? []));
    const projectIds = [...goalIds].filter((id) => !places.has(id));
    if (projectIds.length === 0) return ok(places);
    const gone = await this.call(ListDealsUcDef, { projectIds }, caller, trace);
    if (!gone.ok) return gone;
    for (const { projectId, name } of gone.value) places.set(projectId, name);
    return ok(places);
  }

  protected async execute(
    _input: Input,
    { entries, places, names }: Loaded & Fetched,
  ) {
    return ok({
      entries: entries.map((entry) => entryView(entry, names, places)),
    });
  }
}
