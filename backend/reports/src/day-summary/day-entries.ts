import { ListDoneWorkUcDef } from '@polis/domain/labor/contract';
import type { ListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  type ListDealsUcDef,
  ListDoneTasksUcDef,
} from '@polis/domain/projects/contract';
import { dayAt, type SummaryWindow } from '@polis/domain/reports';
import type { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import {
  type InputOf,
  type OutputOf,
  ok,
  type Result,
  type UseCaseErrorOf,
} from 'dmg-core';
import type { ReportRepo } from '../report/report.repo';
import {
  type BareEntry,
  type Deal,
  entriesOfDone,
  entryOfReport,
} from '../report/report-entries';

type Done = typeof ListDoneTasksUcDef | typeof ListDoneWorkUcDef;
type Neighbours =
  | Done
  | typeof ListPolisesUcDef
  | typeof ListDealsUcDef
  | typeof GetUsersByIdsUcDef;

/** Вопрос соседу — `this.call` операции или задания, от их имени. */
export type Ask<N extends Neighbours = Neighbours> = <C extends N>(
  def: C,
  input: InputOf<C>,
) => Promise<Result<OutputOf<C>, UseCaseErrorOf<C>>>;

/** Чем читать: соседи и свои отчёты. */
export type Sources<A = Ask> = {
  readonly ask: A;
  readonly reportRepo: ReportRepo;
};

export type Period = Pick<SummaryWindow, 'from' | 'to' | 'timeZone'>;

/**
 * Записи этих полисов и их дел за все промежутки сразу; дни отчётов — с запасом
 * до границ. День поручения и работы — в поясе первого промежутка.
 */
export async function entriesIn(
  { ask, reportRepo }: Sources<Ask<Done>>,
  {
    polisIds,
    deals,
  }: {
    readonly polisIds: readonly string[];
    readonly deals: readonly Deal[];
  },
  [first, ...others]: readonly [Period, ...Period[]],
) {
  const periods = [first, ...others];
  const from = Math.min(...periods.map((period) => period.from));
  const to = Math.max(...periods.map((period) => period.to));
  const asked = { polisIds: [...polisIds], from, to };
  const tasks = await ask(ListDoneTasksUcDef, asked);
  if (!tasks.ok) return tasks;
  const projectIds = deals.map(({ projectId }) => projectId);
  const works = await ask(ListDoneWorkUcDef, { projectIds, from, to });
  if (!works.ok) return works;
  const days = periods
    .flatMap(({ from, to, timeZone }) =>
      [from, to].map((at) => dayAt(at, timeZone)),
    )
    .toSorted();
  const reports = await reportRepo.findByPolises(
    polisIds,
    days.at(0) ?? '',
    days.at(-1) ?? '',
  );
  const done = { tasks: tasks.value, works: works.value, deals };
  return ok<BareEntry[]>([
    ...reports.map(entryOfReport),
    ...entriesOfDone(done, first.timeZone),
  ]);
}
