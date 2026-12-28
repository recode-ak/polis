import type { Task } from './words/task-words';

/**
 * Кто человек в задаче прямо сейчас; у задачи приложения — никто, вышедший из
 * полиса исполнитель или названный — тоже. У закрытой есть только тот, кто
 * закрыл её выполненной: отчёт — его, и после выхода из полиса.
 */
export const taskRole = (
  { state, closed, app, assignee, people, author }: Task,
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
    closer: state === 'done' && app === undefined && mine(closed?.by),
    said: closed?.words !== undefined,
  };
};

/** Что из этого следует: правило одно и для кирпича, и для экрана. */
export const actionsOf = ({
  does,
  asked,
  gave,
  last,
  closer,
  said,
}: ReturnType<typeof taskRole>) => ({
  take: asked,
  complete: does,
  decline: does || asked,
  /** Отказ закроет задачу: предупреди до нажатия. */
  declineCloses: (does || asked) && last,
  cancel: gave,
  /** Сказать впервые или заново после стирания. */
  sayWords: closer && !said,
  /** Операция та же, `sayTaskWords`, а прежний текст останется виден. */
  reviseWords: closer && said,
  eraseWords: closer && said,
});

/**
 * Что этот человек может сделать с поручением; имена — как у операций, кроме
 * отчёта: `sayWords` и `reviseWords` — `sayTaskWords`, `eraseWords` —
 * `eraseTaskWords`.
 * `task` — ответ `getTask`, своя ли она, скажет `OwnTasks`. Прав организатора
 * здесь не видно: он закрывает и отменяет и чужое. Не видно и того, что автор
 * вышел из полиса: `cancel` у него есть, а polis откажет.
 */
export const taskActions = (task: Task, personId: string | undefined) =>
  actionsOf(taskRole(task, personId));
