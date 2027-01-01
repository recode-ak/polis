import type { PeopleNames } from '@polis/kernel';
import type { PlaceNames } from '../report/report-entries';

/** Нынешние имена людей, полисов и дел. */
export type Names = {
  readonly places: PlaceNames;
  readonly names: PeopleNames;
};

/** Полис, а названа цель — и она, с именами. */
export function placeView(
  places: PlaceNames,
  polisId: string,
  goalId: string | undefined,
) {
  const nameOf = (id: string) => places.get(id) ?? id;
  return {
    polis: { polisId, name: nameOf(polisId) },
    ...(goalId && { goal: { projectId: goalId, name: nameOf(goalId) } }),
  };
}
