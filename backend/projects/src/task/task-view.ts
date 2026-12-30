import type { PolisPeople, TaskAr, TaskGoal } from '@polis/domain/projects';
import type { PeopleNames } from '@polis/kernel';
import type { ProjectRepo } from '../project/project.repo';

/** Цели задач с нынешними именами, по id. */
export type TaskGoals = ReadonlyMap<string, TaskGoal>;

/** Все цели — одним чтением: у ведущего их десятки. */
export async function goalsOf(
  repo: ProjectRepo,
  tasks: readonly TaskAr[],
): Promise<TaskGoals> {
  const ids = [...new Set(tasks.flatMap(({ goalId }) => goalId ?? []))];
  const found = ids.length > 0 ? await repo.findByIds(ids) : [];
  return new Map(
    found.map(({ uuid, name }) => [uuid, { projectId: uuid, name }]),
  );
}

/** Что о задаче говорят списки и она сама. */
export function taskSummary(
  task: TaskAr,
  polisName: string,
  goals: TaskGoals,
  names: PeopleNames,
) {
  const { taskId, polisId, goalId, text, due, authorId, ...said } =
    task.details();
  const { state, since, happened, app } = said;
  return {
    taskId,
    polis: { polisId, name: polisName },
    goal: goalId === undefined ? undefined : goals.get(goalId),
    ...{ text, due, state, since },
    ...(happened && { happened }),
    ...(app && { app }),
    ...(authorId && { author: names.person(authorId) }),
  };
}

/**
 * Задача целиком: ещё и кто делает, кому предложили, здесь ли они и чем
 * кончилась. Здесь ли люди, говорят только об открытом поручении: закрытое уже
 * никто не делает, а людей задачи приложения назвало оно. Прочим `people` не
 * нужен.
 */
export function taskDetails(
  task: TaskAr,
  polisName: string,
  goals: TaskGoals,
  names: PeopleNames,
  people?: PolisPeople,
) {
  const { assignee, people: listed, closed } = task.details();
  const isHere = (id: string) =>
    !task.isOpen || task.app !== undefined || people?.includes(id) === true;
  const shown = (personId: string) => ({
    person: names.person(personId),
    left: !isHere(personId),
  });
  return {
    ...taskSummary(task, polisName, goals, names),
    assignee: assignee && {
      ...shown(assignee.personId),
      ...{ how: assignee.how, at: assignee.at },
    },
    people: listed?.map(({ personId, declinedAt }) => ({
      ...shown(personId),
      ...(declinedAt !== undefined && { declinedAt }),
    })),
    vacant: task.isOpen && !task.isOfAgent && !task.doerIds.some(isHere),
    ...(task.isOfAgent && { agent: true as const }),
    closed: closed && {
      ...closed,
      by: closed.by === undefined ? undefined : names.person(closed.by),
    },
  };
}
