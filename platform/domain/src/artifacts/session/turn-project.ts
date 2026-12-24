import type { PathAction } from './session-part.types';

/** Действие хода и место, где оно было; `null` — вне репозиториев. */
export type TurnAction = {
  readonly place: string | null;
  readonly kind: PathAction['kind'];
};

const WEIGHTS: Record<PathAction['kind'], number> = {
  edit: 3,
  shell: 2,
  read: 1,
};

/**
 * Место каждого хода — где у него наибольший вес действий. Без действий в
 * репозиториях — место прошлого хода, у первого — `before`; поровну — тоже
 * прошлое, если оно среди равных. Перенесено из chronicle
 * (`src/domain/turn-project.ts`).
 */
export function turnPlaces(
  turns: readonly (readonly TurnAction[])[],
  before: string | null,
): (string | null)[] {
  let last = before;
  return turns.map((actions) => {
    const leaders = heaviest(actions);
    const [first] = leaders;
    if (first !== undefined && (last === null || !leaders.includes(last))) {
      last = first;
    }
    return last;
  });
}

/** Места с наибольшим весом, в порядке появления; действий нет — пусто. */
function heaviest(actions: readonly TurnAction[]): readonly string[] {
  const weights = new Map<string, number>();
  for (const { place, kind } of actions) {
    if (place === null) continue;
    weights.set(place, (weights.get(place) ?? 0) + WEIGHTS[kind]);
  }
  const max = Math.max(...weights.values());
  return [...weights].filter(([, w]) => w === max).map(([place]) => place);
}
