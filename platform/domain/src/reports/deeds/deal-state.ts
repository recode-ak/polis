import type { HappenedField } from '@polis/kernel';
import type { OutputOf } from 'dmg-core';
import type { InferOutput } from 'valibot';
import type {
  ListDealStepsUcDef,
  ListDealTasksUcDef,
} from '../../projects/contract';
import {
  momentOfReport,
  type SummaryWindow,
} from '../company-day/summary-time';
import { actingDeal } from '../day-summary/acting-deal';
import type { DealState, DeedTask } from './deeds.state';

/** Дело с мигами его хода и задача — как их отдают «Проекты». */
export type DealSteps = OutputOf<typeof ListDealStepsUcDef>[number];
export type DealTask = OutputOf<typeof ListDealTasksUcDef>[number];

type Fact = {
  readonly at: number;
  readonly happened?: InferOutput<typeof HappenedField>;
};

/** Когда это случилось, а не когда записали: прошлое переносят позже. */
const momentOf = ({ at, happened }: Fact, timeZone: string): number =>
  happened ? momentOfReport(happened.day, at, timeZone) : at;

/** Миг, если к концу промежутка это уже случилось. */
const pastOf = (fact: Fact | undefined, { to, timeZone }: SummaryWindow) => {
  const at = fact && momentOf(fact, timeZone);
  return at !== undefined && at < to ? at : undefined;
};

const ledBy = (...ids: readonly (string | undefined)[]) => {
  const people = ids.filter((id) => id !== undefined);
  return people.length > 0 ? { people } : {};
};

/** С чем дело заводят: вложенная — впереди, верхняя — сразу в работе. */
const bornAs = (
  { goalId, managerId, since }: DealSteps,
  { timeZone }: SummaryWindow,
): DealState => {
  const at = momentOf(since, timeZone);
  return goalId
    ? { step: 'next', at }
    : { step: 'started', at, ...ledBy(managerId) };
};

/**
 * На чём дело стояло в конце промежутка: случившееся позже в счёт не идёт.
 * Ход — только у вложенной, верхняя открытая всегда в работе. Ещё не завели —
 * ничего. Вернули и сдали снова уже после конца — прежней сдачи не видно:
 * «Проекты» помнят последнюю.
 */
export function stateAt(
  deal: DealSteps,
  window: SummaryWindow,
): DealState | undefined {
  const { closed, managerId, acceptorIds = [] } = deal;
  const past = (fact: Fact | undefined) => pastOf(fact, window);
  const over = past(closed);
  if (over !== undefined) {
    const when = {
      at: over,
      ...(over < window.from && { earlier: true as const }),
    };
    if (closed?.stopped) return { step: 'stopped', ...when };
    if (!closed?.by) return { step: 'done', ...when };
    return { step: 'accepted', ...when, ...ledBy(closed.by) };
  }
  if (past(deal.since) === undefined) return undefined;
  if (!deal.goalId) return bornAs(deal, window);
  const [submitted, returned] = [past(deal.submitted), past(deal.returned)];
  if (submitted !== undefined && (returned ?? 0) < submitted) {
    return { step: 'submitted', at: submitted, ...ledBy(...acceptorIds) };
  }
  const started = returned ?? past(deal.started);
  return started === undefined
    ? bornAs(deal, window)
    : { step: 'started', at: started, ...ledBy(managerId) };
}

/**
 * То же для дела, о котором в промежутке записали: завели уже после конца —
 * состояние, с каким завели.
 */
export const namedStateAt = (
  deal: DealSteps,
  window: SummaryWindow,
): DealState => stateAt(deal, window) ?? bornAs(deal, window);

/** Место → его дело: у цели — она сама, у полиса — то, что ведут сейчас. */
export function dealsAt(
  deals: readonly DealSteps[],
  window: SummaryWindow,
): ReadonlyMap<string, DealSteps> {
  const byPlace = Map.groupBy(deals, (d) => d.ownPolisId ?? d.projectId);
  return new Map(
    [...byPlace].flatMap(([id, same]) => {
      // Новое дело полиса могли завести уже после конца.
      const begun = same.filter((deal) => stateAt(deal, window));
      const deal = actingDeal(begun.length > 0 ? begun : same);
      return deal ? [[id, deal] as const] : [];
    }),
  );
}

/** Задачи места к концу промежутка. */
export type TasksAt = {
  /** Сделанные за промежуток, по порядку закрытия. */
  readonly done: DeedTask[];
  /** Открытые по порядку заведения: закрытая позже — ещё здесь. */
  readonly open: DeedTask[];
  readonly doneTotal: number;
};

export function tasksAt(
  tasks: readonly DealTask[],
  window: SummaryWindow,
): TasksAt {
  const ended = tasks.flatMap((task) => {
    const at = pastOf(task.closed, window);
    return task.state === 'done' && at !== undefined ? [{ task, at }] : [];
  });
  const open = tasks.flatMap((task) => {
    const since = pastOf(task.since, window);
    const isOver = pastOf(task.closed, window) !== undefined;
    return since === undefined || isOver ? [] : [{ task, since }];
  });
  return {
    done: ended
      .filter(({ at }) => at >= window.from)
      .toSorted((a, b) => a.at - b.at)
      .map(({ task, at }) => ({
        ...aboutOf(task),
        state: 'done',
        ...(task.closed?.by && { personId: task.closed.by }),
        at,
      })),
    open: open
      .toSorted((a, b) => a.since - b.since)
      .map(({ task }) => ({
        ...aboutOf(task),
        state: openStateOf(task),
        ...(task.assigneeId && { personId: task.assigneeId }),
      })),
    doneTotal: ended.length,
  };
}

const aboutOf = ({ taskId, text, agent }: DealTask) => ({
  ...{ taskId, text },
  ...(agent && { agent }),
});

/**
 * Чем была открытая. Закрытой сейчас прежнее состояние не записано — видно по
 * тому, чья она: закрыло приложение — оно и вело.
 */
function openStateOf({ closed, state, assigneeId }: DealTask) {
  if (state === 'open' || (closed && !closed.by)) return 'open';
  return assigneeId ? 'active' : 'waiting';
}
