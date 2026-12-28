import type { Task } from './words/task-words';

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

/** Что из этого следует: правило одно и для кирпича, и для экрана. */
export const actionsOf = ({
  does,
  asked,
  gave,
  last,
}: ReturnType<typeof taskRole>) => ({
  take: asked,
  complete: does,
  decline: does || asked,
  /** Отказ закроет задачу: предупреди до нажатия. */
  declineCloses: (does || asked) && last,
  cancel: gave,
});

/**
 * Что этот человек может сделать с поручением; имена — как у операций.
 * `task` — ответ `getTask`, своя ли она, скажет `OwnTasks`. Прав организатора
 * здесь не видно: он закрывает и отменяет и чужое. Не видно и того, что автор
 * вышел из полиса: `cancel` у него есть, а polis откажет.
 */
export const taskActions = (task: Task, personId: string | undefined) =>
  actionsOf(taskRole(task, personId));
