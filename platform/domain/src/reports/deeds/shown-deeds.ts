import { cutAt } from '../day-summary/summary-text';
import type { PlaceDeeds, ProjectRow } from './deeds.state';

// Хранится всё, а показываем столько; остальное — числом.
const MAX_TASKS = 10;
const MAX_TOPICS = 5;
const MAX_GOALS = 20;
const MAX_ROWS = 20;
const MAX_ROW_GOALS = 10;
const MAX_BLOCKERS = 5;
const MAX_TEXT = 200;

/** Первые; пустого списка в ответе нет. */
const firstOf = <T>(items: readonly T[] | undefined, max: number) =>
  items && items.length > 0 ? items.slice(0, max) : undefined;
const lastOf = <T>(items: readonly T[], max: number) =>
  items.length > 0 ? items.slice(-max) : undefined;
/** Сколько не поместилось; видны все — ничего. */
const moreThan = (items: readonly unknown[] | undefined, max: number) =>
  items && items.length > max ? items.length - max : undefined;

/** Слова людей в структуре дел — не длиннее договорного. */
export const shortOf = <T extends { readonly text: string }>(said: T): T => ({
  ...said,
  text: cutAt(said.text, MAX_TEXT),
});

/** Итог, каким его показывают; нужного лишь строке здесь нет. */
export function shownDeeds(deeds: PlaceDeeds) {
  const { state, count, tasks, topics, goals, outside, steps } = deeds;
  const { projects, blockers } = deeds;
  return {
    ...{ state, count, outside, steps },
    tasks: tasks && {
      done: lastOf(tasks.done, MAX_TASKS),
      moreDone: moreThan(tasks.done, MAX_TASKS),
      open: firstOf(tasks.open, MAX_TASKS),
      moreOpen: moreThan(tasks.open, MAX_TASKS),
      ...{ doneTotal: tasks.doneTotal, total: tasks.total },
    },
    topics: firstOf(topics, MAX_TOPICS)?.map(shortOf),
    moreTopics: moreThan(topics, MAX_TOPICS),
    goals: firstOf(goals, MAX_GOALS),
    moreGoals: moreThan(goals, MAX_GOALS),
    projects: firstOf(projects, MAX_ROWS),
    moreProjects: moreThan(projects, MAX_ROWS),
    blockers: firstOf(blockers, MAX_BLOCKERS)?.map(shortOf),
    moreBlockers: moreThan(blockers, MAX_BLOCKERS),
  };
}

/** Строка компании, какой её показывают. */
export const shownRow = ({ goals, ...row }: ProjectRow) => ({
  ...row,
  goals: firstOf(goals, MAX_ROW_GOALS),
  moreGoals: moreThan(goals, MAX_ROW_GOALS),
});
