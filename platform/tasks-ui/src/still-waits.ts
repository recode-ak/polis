import type { Task } from './words/task-words';

/**
 * Ждёт ли задача этого человека: он исполнитель или, пока никто не взял, в
 * списке. Спрашивай перед сообщением по свежему `getTask`: пока весть шла,
 * задачу могли закрыть или отдать другому. Своя ли она, скажет `OwnTasks`;
 * вышел ли человек из полиса, здесь не проверено.
 */
export const stillWaits = (
  { closed, assignee, people = [] }: Task,
  personId: string,
): boolean =>
  closed === undefined &&
  (assignee === undefined
    ? people.some(
        ({ person, declinedAt }) =>
          person.personId === personId && declinedAt === undefined,
      )
    : assignee.person.personId === personId);
