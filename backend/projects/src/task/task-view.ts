import type { PolisPeople, TaskAr, TaskGoal } from '@polis/domain/projects';
import type { PeopleNames } from '@polis/kernel';
import type { ProjectRepo } from '../project/project.repo';

/** Цели задач с нынешними именами, по id. */
export type TaskGoals = ReadonlyMap<string, TaskGoal>;

/** Каждую цель спрашивают раз, сколько бы задач в ней ни лежало. */
export async function goalsOf(
  repo: ProjectRepo,
  tasks: readonly TaskAr[],
): Promise<TaskGoals> {
  const ids = new Set(tasks.flatMap(({ goalId }) => goalId ?? []));
  const found = await Promise.all([...ids].map((id) => repo.findById(id)));
  return new Map(
    found
      .filter((goal) => goal !== undefined)
      .map(({ uuid, name }) => [uuid, { projectId: uuid, name }]),
  );
}

/** Что о задаче говорят списки и она сама. */
export function taskSummary(
  task: TaskAr,
  polisName: string,
  goals: TaskGoals,
  names: PeopleNames,
) {
  const { taskId, polisId, goalId, text, due, authorId, state, since } =
    task.details();
  return {
    taskId,
    polis: { polisId, name: polisName },
    goal: goalId === undefined ? undefined : goals.get(goalId),
    ...{ text, due, author: names.person(authorId), state, since },
  };
}

/** Задача целиком: ещё и кто делает, здесь ли он и чем кончилась. */
export function taskDetails(
  task: TaskAr,
  polisName: string,
  goals: TaskGoals,
  names: PeopleNames,
  people: PolisPeople,
) {
  const { assignee, closed } = task.details();
  const { personId, how, at } = assignee;
  const left = !people.includes(personId);
  return {
    ...taskSummary(task, polisName, goals, names),
    assignee: { person: names.person(personId), how, at, left },
    vacant: task.isOpen && left,
    closed: closed && { ...closed, by: names.person(closed.by) },
  };
}
