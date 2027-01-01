import type {
  DealState,
  DealStep,
  PlaceDeeds,
  ProjectRow,
} from './deeds.state';

type Steps = NonNullable<PlaceDeeds['steps']>;
const STEPS = [
  'submitted',
  'started',
  'next',
  'accepted',
  'done',
  'stopped',
] as const satisfies readonly DealStep[];

/** В счёте — открытые и закрытые за промежуток. */
export const stepOf = ({ step, earlier }: DealState): Steps =>
  earlier ? {} : { [step]: 1 };

/** Сумма по состояниям; нулей нет, считать нечего — нет и её. */
export function sumOfSteps(
  all: readonly (Steps | undefined)[],
): Steps | undefined {
  const sums = STEPS.flatMap((step) => {
    const sum = all.reduce((total, one) => total + (one?.[step] ?? 0), 0);
    return sum > 0 ? [[step, sum] as const] : [];
  });
  return sums.length > 0 ? Object.fromEntries(sums) : undefined;
}

/**
 * Счёт компании по всем её строкам: цель с вложенными входит своими вложенными,
 * прочая, как и рассказанная приложением, — сама.
 */
export const stepsOfRows = (
  rows: readonly Pick<ProjectRow, 'goalsTotal' | 'steps' | 'state'>[],
): Steps | undefined =>
  sumOfSteps(
    rows.map(({ goalsTotal, steps, state }) =>
      goalsTotal ? steps : state && stepOf(state),
    ),
  );
