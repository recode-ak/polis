import type { DaySummaryAr } from '@polis/domain/reports';
import type { PeopleNames } from '@polis/kernel';
import type { PlaceNames } from '../report/report-entries';

/** Нынешние имена людей, полисов и дел. */
export type Names = {
  readonly places: PlaceNames;
  readonly names: PeopleNames;
};

/** День, конец, полис раньше своих целей, id: ответ одинаков всегда. */
export const byDay = (a: DaySummaryAr, b: DaySummaryAr): number =>
  Number(a.day > b.day) - Number(a.day < b.day) ||
  a.to - b.to ||
  Number(!!a.place.goalId) - Number(!!b.place.goalId) ||
  Number(a.uuid > b.uuid) - Number(a.uuid < b.uuid);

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

/** Люди, которых называет итог. */
export const peopleOf = (summary: DaySummaryAr): string[] =>
  summary.details().people.map(({ personId }) => personId);

/** Итог дня для ответа; `missed` — сколько записей в него не вошло. */
export function summaryView(
  summary: DaySummaryAr,
  { places, names }: Names,
  missed: number,
) {
  const { summaryId, polisId, goalId, ...rest } = summary.details();
  const { text, people, blockers, moreBlockers, ...about } = rest;
  const { day, from, to, timeZone, standing, minutes, made } = about;
  return {
    ...{ id: summaryId, ...placeView(places, polisId, goalId) },
    ...{ day, from, to, timeZone, standing, minutes, made },
    words: {
      text,
      ...(people.length > 0 && {
        people: people.map(({ personId, text }) => ({
          ...{ person: names.person(personId), text },
        })),
      }),
      ...(blockers.length > 0 && {
        blockers: blockers.map(
          ({ text, topic, polisId, goalId, maybeCleared }) => ({
            ...{ text, topic, ...placeView(places, polisId, goalId) },
            maybeCleared,
          }),
        ),
      }),
      moreBlockers,
    },
    missed,
  };
}
