import {
  type PlaceDeeds,
  type ProjectRow,
  shownDeeds,
  shownRow,
} from '@polis/domain/reports';
import { type Names, placeView } from './summary-view';

/** Кого называет структура дел: принимающие, ведущие, исполнители, авторы. */
export const peopleOfDeeds = ({
  state,
  tasks,
  topics = [],
  goals = [],
}: PlaceDeeds): string[] => [
  ...[state, ...goals.map((goal) => goal.state)].flatMap(
    (one) => one?.people ?? [],
  ),
  ...[...(tasks?.done ?? []), ...(tasks?.open ?? [])].flatMap(
    ({ personId }) => personId ?? [],
  ),
  ...topics.flatMap(({ people = [] }) => people),
];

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

/** Структура проекта или цели для ответа. */
export function deedsView(deeds: PlaceDeeds, names: Names) {
  const { state, tasks, topics, goals, blockers, ...rest } = shownDeeds(deeds);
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
