import type { DaySummaryAr } from '@polis/domain/reports';
import { deedsView, peopleOfDeeds } from './deeds-view';
import { type Names, placeView } from './place-view';

/** День, конец, полис раньше своих целей, id: ответ одинаков всегда. */
export const byDay = (a: DaySummaryAr, b: DaySummaryAr): number =>
  Number(a.day > b.day) - Number(a.day < b.day) ||
  a.to - b.to ||
  Number(!!a.place.goalId) - Number(!!b.place.goalId) ||
  Number(a.uuid > b.uuid) - Number(a.uuid < b.uuid);

/** Люди, которых называет итог. */
export function peopleOf(summary: DaySummaryAr): string[] {
  const { words, deeds } = summary.details();
  const told = words?.people.map(({ personId }) => personId) ?? [];
  return [...told, ...peopleOfDeeds(deeds ?? {})];
}

/** Итог дня для ответа; `missed` — сколько записей в него не вошло. */
export function summaryView(
  summary: DaySummaryAr,
  names: Names,
  missed: number,
) {
  const about = summary.details();
  const { summaryId, polisId, goalId, words, deeds } = about;
  const { day, from, to, timeZone, standing, minutes, made } = about;
  return {
    ...{ id: summaryId, ...placeView(names.places, polisId, goalId) },
    ...{ day, from, to, timeZone, standing, minutes, made },
    ...(words && { words: wordsView(words, names) }),
    ...(deeds && { deeds: deedsView(deeds, names) }),
    missed,
  };
}

type Words = NonNullable<ReturnType<DaySummaryAr['details']>['words']>;

const wordsView = (
  { text, people, blockers, moreBlockers }: Words,
  { places, names }: Names,
) => ({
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
});
