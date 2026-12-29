import { ListDoneWorkUcDef } from '@polis/domain/labor/contract';
import { ListPolisesUcDef } from '@polis/domain/polis/contract';
import { ListDoneTasksUcDef } from '@polis/domain/projects/contract';
import {
  type DaySummaryAr,
  DaySummaryErrors,
  ListSummaryEntriesUcDef,
  type ReportsModuleDef,
} from '@polis/domain/reports';
import type { PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import {
  type BareEntry,
  byDay,
  entriesOfDone,
  entryOfReport,
  entryView,
  type PlaceNames,
  peopleIn,
} from '../../report/report-entries';
import type { ReportsDeps } from '../../reports.module';
import type { Ask } from '../day-entries';
import {
  dealsById,
  peopleNames,
  placeNames,
  standingNow,
} from '../standing-now';

type Input = ParsedInputOf<typeof ListSummaryEntriesUcDef>;
type Loaded = { readonly summary: DaySummaryAr };
type Fetched = {
  readonly entered: readonly BareEntry[];
  readonly missed: readonly BareEntry[];
  readonly places: PlaceNames;
  readonly names: PeopleNames;
};

export class ListSummaryEntriesUc extends UseCaseFromDef<
  typeof ListSummaryEntriesUcDef,
  ReportsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(ListSummaryEntriesUcDef, deps, module);
  }

  protected async load({ summaryId }: Input) {
    const summary = await this.resolve.daySummaryRepo.findById(summaryId);
    return summary
      ? ok({ summary })
      : DaySummaryErrors.NOT_FOUND.err({ summaryId });
  }

  protected override async fetch(
    _input: Input,
    { summary }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const ask: Ask = (def, about) => this.call(def, about, caller, trace);
    const polises = await ask(ListPolisesUcDef, {});
    if (!polises.ok) return polises;
    const { reportRepo } = this.resolve;
    const sources = { ask, reportRepo };
    const now = await standingNow(sources, polises.value, [summary]);
    if (!now.ok) return now;
    const missedIds = new Set(now.value.missed(summary).map(({ id }) => id));
    const missed = now.value.entries.filter(({ id }) => missedIds.has(id));
    const entered = await this.entered(summary, ask);
    if (!entered.ok) return entered;

    const all = [...entered.value, ...missed];
    const places = await placeNames(
      ask,
      { polises: polises.value, deals: now.value.deals },
      all.flatMap(({ goalId }) => goalId ?? []),
    );
    if (!places.ok) return places;
    const people = await peopleNames(ask, all.flatMap(peopleIn));
    if (!people.ok) return people;
    return ok({
      ...{ entered: entered.value, missed, places: places.value },
      names: people.value.names,
    });
  }

  /**
   * Вошедшие — по id: их дело могли передать. Стёртого отчёта и скрытой работы
   * нет, а поручение остаётся: в нём сказано, что нужно было сделать.
   */
  private async entered(summary: DaySummaryAr, ask: Ask) {
    const { entered } = summary.composed();
    const ids = (kind: BareEntry['kind']) =>
      entered.flatMap((entry) => (entry.kind === kind ? [entry.id] : []));
    const reports = await this.resolve.reportRepo.findByIds(ids('report'));
    const tasks = await ask(ListDoneTasksUcDef, { taskIds: ids('task') });
    if (!tasks.ok) return tasks;
    const works = await ask(ListDoneWorkUcDef, { workIds: ids('work') });
    if (!works.ok) return works;
    const deals = await dealsById(
      ask,
      works.value.map(({ projectId }) => projectId),
    );
    if (!deals.ok) return deals;
    const done = { tasks: tasks.value, works: works.value, deals: deals.value };
    return ok(
      [
        ...reports.map(entryOfReport),
        ...entriesOfDone(done, summary.period.timeZone),
      ].filter(({ task, words }) => task ?? words),
    );
  }

  protected async execute(
    _input: Input,
    { entered, missed, places, names }: Loaded & Fetched,
  ) {
    const view = (entries: readonly BareEntry[]) =>
      entries.toSorted(byDay).map((entry) => entryView(entry, names, places));
    return ok({ entered: view(entered), missed: view(missed) });
  }
}
