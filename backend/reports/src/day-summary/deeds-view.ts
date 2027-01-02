import {
  type PlaceDeeds,
  type ProjectRow,
  shownDeeds,
  shownRow,
} from '@polis/domain/reports';
import { type Names, placeView } from './place-view';

/** Кого называет структура дел: принимающие, ведущие, исполнители, авторы. */
export const peopleOfDeeds = ({
  state,
  tasks,
  topics = [],
  goals = [],
  projects = [],
}: PlaceDeeds): string[] => [
  ...[
    { state },
    ...goals,
    ...projects.flatMap((row) => [row, ...(row.goals ?? [])]),
  ].flatMap((one) => one.state?.people ?? []),
  ...[...(tasks?.done ?? []), ...(tasks?.open ?? [])].flatMap(
    ({ personId }) => personId ?? [],
  ),
  ...topics.flatMap(({ people = [] }) => people),
];

/** Цели, которые она называет: строками, в строках проектов и у помех. */
export const goalsOfDeeds = ({
  goals = [],
  projects = [],
  blockers = [],
}: PlaceDeeds): string[] =>
  [
    ...[...goals, ...projects, ...blockers],
    ...projects.flatMap((row) => row.goals ?? []),
  ].flatMap(({ goalId }) => goalId ?? []);

const withNames = <T extends { readonly people?: string[] | undefined }>(
  { people, ...about }: T,
  { names }: Names,
) => ({ ...about, people: people?.map((id) => names.person(id)) });

const goalsView = (goals: PlaceDeeds['goals'], names: Names) =>
  goals?.map(({ goalId, state, ...row }) => ({
    goal: { projectId: goalId, name: names.places.get(goalId) ?? goalId },
    ...{ state: withNames(state, names), ...row },
  }));

const tasksView = (
  tasks: NonNullable<PlaceDeeds['tasks']>['done'] | undefined,
  { names }: Names,
) =>
  tasks?.map(({ personId, ...task }) => ({
    ...task,
    person: personId === undefined ? undefined : names.person(personId),
  }));

/** Структура дел для ответа. */
export function deedsView(deeds: PlaceDeeds, names: Names) {
  const shown = shownDeeds(deeds);
  const { state, tasks, topics, goals, projects, blockers, ...rest } = shown;
  return {
    ...rest,
    state: state && withNames(state, names),
    tasks: tasks && {
      ...tasks,
      done: tasksView(tasks.done, names),
      open: tasksView(tasks.open, names),
    },
    topics: topics?.map((topic) => withNames(topic, names)),
    goals: goalsView(goals, names),
    projects: projects?.map((row) => rowView(row, names)),
    blockers: blockers?.map(({ polisId, goalId, ...blocker }) => ({
      ...{ ...blocker, ...placeView(names.places, polisId, goalId) },
    })),
  };
}

/** Строка компании или подразделения для ответа. */
export function rowView(row: ProjectRow, names: Names) {
  const { polisId, goalId, state, goals, ...rest } = shownRow(row);
  return {
    ...{ ...placeView(names.places, polisId, goalId), ...rest },
    state: state && withNames(state, names),
    goals: goalsView(goals, names),
  };
}
