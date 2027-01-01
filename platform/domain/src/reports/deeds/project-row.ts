import type { PlaceRef } from '../day-summary/summary-place';
import type { DealState, PlaceDeeds, ProjectRow } from './deeds.state';

/** Чья строка: есть и у рассказанного, и у помеченного. */
export const rowHeadOf = (
  { polisId, goalId }: PlaceRef,
  { state, current }: PlaceDeeds,
): ProjectRow => ({
  polisId,
  ...(goalId && state && { goalId, state: withoutPeople(state) }),
  ...(current && { current }),
});

/**
 * Строка проекта или цели у компании — из их же структуры, и записанной: второй
 * раз ничего не считаем.
 */
export function projectRowOf(
  place: PlaceRef,
  due: string | undefined,
  deeds: PlaceDeeds,
): ProjectRow {
  const { goalsTotal, count, goals, steps, outside, blockers } = deeds;
  return {
    ...rowHeadOf(place, deeds),
    ...{ goalsTotal, ...planOf(due, deeds) },
    ...(count !== undefined && { count }),
    ...(goals && {
      goals: goals.map((goal) => ({
        ...goal,
        state: withoutPeople(goal.state),
      })),
    }),
    ...(steps && { steps }),
    ...(outside && { outside }),
    ...(blockers && { blockersTotal: blockers.length }),
  };
}

/** Имена у компании не называют (279). */
const withoutPeople = ({ people: _, ...state }: DealState): DealState => state;

/** Срок и счёт задач в строке. */
export const planOf = (due: string | undefined, { tasks }: PlaceDeeds) => ({
  ...(due && { due }),
  ...(tasks && {
    tasks: {
      ...{ doneTotal: tasks.doneTotal, total: tasks.total },
      done: tasks.done.length,
    },
  }),
});
