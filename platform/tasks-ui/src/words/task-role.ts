import type { Task } from './task-words';

/**
 * Кто человек в задаче прямо сейчас; у закрытой и у задачи приложения — никто,
 * вышедший из полиса исполнитель или названный — тоже.
 */
export const taskRole = (
  { closed, app, assignee, people, author }: Task,
  personId: string | undefined,
) => {
  const alive = closed === undefined && app === undefined;
  const mine = (person: { personId: string } | undefined) =>
    personId !== undefined && person?.personId === personId;
  const inForce = (people ?? []).filter(
    ({ declinedAt }) => declinedAt === undefined,
  );
  return {
    does: alive && assignee?.left === false && mine(assignee.person),
    asked:
      alive &&
      assignee === undefined &&
      inForce.some(({ person, left }) => mine(person) && !left),
    gave: alive && mine(author),
    /** Откажется — и задача закроется: больше она никому не предложена. */
    last: inForce.every(({ person }) => mine(person)),
  };
};
