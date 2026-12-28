import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  GetProjectUcDef,
  ListDoneTasksUcDef,
  ListProjectsUcDef,
} from '@polis/domain/projects/contract';
import {
  ListReportsUcDef,
  type ReportAr,
  type ReportsModuleDef,
} from '@polis/domain/reports';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { daysIn, PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ReportsDeps } from '../../reports.module';
import {
  type BareEntry,
  byDay,
  entryOfReport,
  entryOfTask,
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

const DAY = 86_400_000;

/**
 * Миги, среди которых эти дни в любом поясе: от UTC он отстоит меньше чем на
 * сутки. Раньше 1970-го мигов нет.
 */
const around = (from: string, to: string) => ({
  from: Math.max(0, Date.parse(from) - DAY),
  to: Math.max(0, Date.parse(to) + 2 * DAY),
});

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

  protected async load({ goalId, polisId = '', from, to }: Input) {
    const { reportRepo } = this.resolve;
    const reports = goalId
      ? await reportRepo.findByGoal(goalId, from, to)
      : await reportRepo.findByPolis(polisId, from, to);
    return ok({ reports });
  }

  protected override async fetch(
    { goalId, polisId, from, to, timeZone }: Input,
    { reports }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    // Он же отказывает незнакомым цели и полису.
    const asked = { goalId, polisId, ...around(from, to) };
    const tasks = await this.call(ListDoneTasksUcDef, asked, caller, trace);
    if (!tasks.ok) return tasks;
    const dayOf = daysIn(timeZone);
    const done = tasks.value
      .map((task) => entryOfTask(task, dayOf(task.closed.at)))
      .filter(({ day }) => day >= from && day <= to);
    const entries = [...reports.map(entryOfReport), ...done].toSorted(byDay);

    const goals = new Map(
      tasks.value.flatMap(({ goal }) =>
        goal ? [[goal.projectId, goal.name] as const] : [],
      ),
    );
    const places = await this.places(entries, goals, polisId, caller, trace);
    if (!places.ok) return places;
    const userIds = [...new Set(entries.flatMap(peopleIn))];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    const { names } = named.value;
    return ok({ entries, places: places.value, names });
  }

  /**
   * Имена полисов и целей. Цели полиса — одним списком: их бывают сотни; по
   * одной — только переданные другому полису: в списке их уже нет.
   */
  private async places(
    entries: readonly BareEntry[],
    goals: ReadonlyMap<string, string>,
    polisId: string | undefined,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const places = new Map(goals);
    for (const id of new Set(entries.map((entry) => entry.polisId))) {
      const input = { polisId: id };
      const polis = await this.call(GetPolisUcDef, input, caller, trace);
      if (!polis.ok) return polis;
      places.set(id, polis.value.name);
    }
    const unnamed = () =>
      new Set(
        entries.flatMap(({ goalId }) =>
          goalId && !places.has(goalId) ? [goalId] : [],
        ),
      );
    if (polisId && unnamed().size > 0) {
      const listed = await this.call(
        ListProjectsUcDef,
        { polisId },
        caller,
        trace,
      );
      if (!listed.ok) return listed;
      for (const { projectId, name } of listed.value) {
        places.set(projectId, name);
      }
    }
    for (const projectId of unnamed()) {
      const input = { projectId };
      const goal = await this.call(GetProjectUcDef, input, caller, trace);
      if (!goal.ok) return goal;
      places.set(projectId, goal.value.name);
    }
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
