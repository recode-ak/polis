import { ListDoneWorkUcDef } from '@polis/domain/labor/contract';
import type { ListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  type ListDealStepsUcDef,
  type ListDealsUcDef,
  type ListDealTasksUcDef,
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
/** Те, кому нужен и ход дел: спрашивают не все чтения. */
export type DealNeighbours =
  | typeof ListDealStepsUcDef
  | typeof ListDealTasksUcDef;

/** Вопрос соседу — `this.call` операции или задания, от их имени. */
export type Ask<N extends Neighbours | DealNeighbours = Neighbours> = <
  C extends N,
>(
  def: C,
  input: InputOf<C>,
) => Promise<Result<OutputOf<C>, UseCaseErrorOf<C>>>;

/** Чем читать: соседи и свои отчёты. */
export type Sources<A = Ask> = {
  readonly ask: A;
  readonly reportRepo: ReportRepo;
};

export type Period = Pick<SummaryWindow, 'from' | 'to' | 'timeZone'>;

/** Чьи записи: полисов, целей, где бы их ни записали, и работа по делам. */
type Whose = {
  readonly polisIds: readonly string[];
  readonly goalIds?: readonly string[];
  readonly deals: readonly Deal[];
};
/** Дни отчётов, миги прочего и пояс, в котором у него день. */
type Span = {
  readonly days: { readonly from: string; readonly to: string };
  readonly moments: { readonly from: number; readonly to: number };
  readonly timeZone: string;
};

/** Записи за это время, каждая один раз; порядок не обещан. */
export async function readEntries(
  { ask, reportRepo }: Sources<Ask<Done>>,
  { polisIds, goalIds, deals }: Whose,
  { days, moments, timeZone }: Span,
) {
  const tasks = await ask(ListDoneTasksUcDef, {
    ...{ polisIds: [...polisIds], ...moments },
    ...(goalIds && { goalIds: [...goalIds] }),
  });
  if (!tasks.ok) return tasks;
  const projectIds = deals.map(({ projectId }) => projectId);
  const works = await ask(ListDoneWorkUcDef, { projectIds, ...moments });
  if (!works.ok) return works;
  const { from, to } = days;
  const inPolises = await reportRepo.findByPolises(polisIds, from, to);
  const ofGoals = await reportRepo.findByGoals(goalIds ?? [], from, to);
  const known = new Set(polisIds);
  const done = { tasks: tasks.value, works: works.value, deals };
  return ok<BareEntry[]>([
    ...[
      ...inPolises,
      ...ofGoals.filter(({ polisId }) => !known.has(polisId)),
    ].map(entryOfReport),
    ...entriesOfDone(done, timeZone),
  ]);
}

/**
 * Записи этих полисов и их дел за все промежутки сразу; дни отчётов — с запасом
 * до границ. День поручения и работы — в поясе первого промежутка.
 */
export async function entriesIn(
  sources: Sources<Ask<Done>>,
  whose: Whose,
  [first, ...others]: readonly [Period, ...Period[]],
) {
  const periods = [first, ...others];
  const days = periods
    .flatMap(({ from, to, timeZone }) =>
      [from, to].map((at) => dayAt(at, timeZone)),
    )
    .toSorted();
  return readEntries(sources, whose, {
    days: { from: days.at(0) ?? '', to: days.at(-1) ?? '' },
    moments: {
      from: Math.min(...periods.map((period) => period.from)),
      to: Math.max(...periods.map((period) => period.to)),
    },
    timeZone: first.timeZone,
  });
}
