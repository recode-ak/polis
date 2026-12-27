import type { Task } from './task-words';

/** Кто человек в задаче прямо сейчас; у закрытой и у задачи приложения — никто. */
export const taskRole = (
  { closed, app, assignee, people, author }: Task,
  personId: string | undefined,
) => {
  const alive = closed === undefined && app === undefined;
  const mine = (person: { personId: string } | undefined) =>
    personId !== undefined && person?.personId === personId;
  return {
    does: alive && mine(assignee?.person),
    asked:
      alive &&
      assignee === undefined &&
      (people ?? []).some(
        ({ person, declinedAt }) => mine(person) && declinedAt === undefined,
      ),
    gave: alive && mine(author),
  };
};
