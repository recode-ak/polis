import { ListDoneWorkUcDef } from '@polis/domain/labor/contract';
import { ListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  ListDealsUcDef,
  ListDoneTasksUcDef,
} from '@polis/domain/projects/contract';
import {
  ListPersonReportsUcDef,
  type ReportAr,
  type ReportsModuleDef,
} from '@polis/domain/reports';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { daysIn, PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, CoreErrors, err, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ReportsDeps } from '../../reports.module';
import {
  around,
  type BareEntry,
  byDay,
  type Deal,
  entryOfReport,
  entryOfTask,
  entryOfWork,
  entryView,
  type PlaceNames,
  peopleIn,
} from '../report-entries';

type Input = ParsedInputOf<typeof ListPersonReportsUcDef>;
type Loaded = { readonly reports: readonly ReportAr[] };
type Fetched = {
  readonly entries: readonly BareEntry[];
  readonly places: PlaceNames;
  readonly names: PeopleNames;
};

export class ListPersonReportsUc extends UseCaseFromDef<
  typeof ListPersonReportsUcDef,
  ReportsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(ListPersonReportsUcDef, deps, module);
  }

  protected async load({ personId, from, to }: Input) {
    const { reportRepo } = this.resolve;
    return ok({ reports: await reportRepo.findByPerson(personId, from, to) });
  }

  protected override async fetch(
    { personId, from, to, timeZone }: Input,
    { reports }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const asked = { personId, ...around(from, to) };
    const tasks = await this.call(ListDoneTasksUcDef, asked, caller, trace);
    if (!tasks.ok) {
      const { error } = tasks;
      // Место не названо, и не найтись ему неоткуда: это сбой, а не отказ.
      const { code } = error;
      return code === 'POLIS_NOT_FOUND' || code === 'PROJECT_NOT_FOUND'
        ? CoreErrors.SERVER_INTERNAL.err()
        : err(error);
    }
    const works = await this.call(ListDoneWorkUcDef, asked, caller, trace);
    if (!works.ok) return works;

    const dayOf = daysIn(timeZone);
    const isAsked = ({ day }: { readonly day: string }) =>
      day >= from && day <= to;
    const said = [
      ...reports.map(entryOfReport),
      ...tasks.value
        .map((task) => entryOfTask(task, dayOf(task.closed.at)))
        .filter(isAsked),
    ];
    const worked = works.value
      .map((work) => ({ work, day: dayOf(work.endedAt) }))
      .filter(isAsked);

    const deals = await this.dealsOf(
      [
        ...said.flatMap(({ goalId }) => goalId ?? []),
        ...worked.map(({ work }) => work.projectId),
      ],
      caller,
      trace,
    );
    if (!deals.ok) return deals;
    const byId = new Map(deals.value.map((deal) => [deal.projectId, deal]));
    const entries = [
      ...said,
      ...worked.flatMap(({ work, day }) => {
        const deal = byId.get(work.projectId);
        return deal ? [entryOfWork(work, deal, day)] : [];
      }),
    ].toSorted(byDay);

    // Имена всех полисов — одним ответом: человек бывал во многих, а вопрос о
    // каждом тянет за собой и вопрос о его людях.
    const polises = await this.call(ListPolisesUcDef, {}, caller, trace);
    if (!polises.ok) return polises;
    const places = new Map([
      ...polises.value.map(({ polisId, name }) => [polisId, name] as const),
      ...deals.value.map(({ projectId, name }) => [projectId, name] as const),
    ]);
    const userIds = [...new Set(entries.flatMap(peopleIn))];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    return ok({ entries, places, names: named.value.names });
  }

  /** Все дела записей — одним ответом: сколько бы записей ни было. */
  private async dealsOf(
    ids: readonly string[],
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const projectIds = [...new Set(ids)];
    if (projectIds.length === 0) return ok<Deal[]>([]);
    return this.call(ListDealsUcDef, { projectIds }, caller, trace);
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
