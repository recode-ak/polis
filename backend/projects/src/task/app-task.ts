import { type AppTask, TaskAr, type TaskGoal } from '@polis/domain/projects';
import { CoreErrors, ok, type Timestamp } from 'dmg-core';

/** Кто ведёт полис и какое приложение подписало запрос. */
type Sender = {
  readonly ownerApp: string | undefined;
  readonly app: string | undefined;
};

const denied = () =>
  CoreErrors.ACCESS_DENIED.err({
    rule: 'ownerAlone',
    denyMessage:
      'Задачи людям открывает и закрывает само приложение, которое ведёт полис: сделай это из него, со своей подписью.',
  });

/** Приложение себя назвало: свои задачи — по этому имени. */
export const checkNamed = (app: string | undefined) =>
  app === undefined ? denied() : ok();

/** Полис ведёт это приложение; человек за вызовом ничего не добавляет. */
export const checkOwner = ({ ownerApp, app }: Sender) =>
  app !== undefined && app === ownerApp ? ok() : denied();

/** Одна задача, как её назвало приложение; цель — уже с именем. */
export type SaidAppTask = Omit<AppTask, 'goal' | 'due' | 'expiresAt'> & {
  readonly goal: TaskGoal | undefined;
  readonly due?: string | undefined;
  readonly since?: Timestamp | undefined;
  readonly expiresAt?: Timestamp | undefined;
};

/** Открытая задача с этим ключом и цель, где она лежит сейчас. */
export type CurrentAppTask = {
  readonly current: TaskAr | undefined;
  readonly wasGoal: TaskGoal | null;
};

/**
 * Открыть или привести открытую к сказанному. `changed` нет — всё так и было:
 * писать нечего, и версия прежняя.
 */
export function sayAppTask(
  { goal, due, since, expiresAt, ...said }: SaidAppTask,
  { current, wasGoal }: CurrentAppTask,
  app: string,
  now: Timestamp,
) {
  const task = {
    ...said,
    ...(goal && { goal }),
    ...(due !== undefined && { due }),
    ...(expiresAt !== undefined && { expiresAt }),
  };
  if (!current) {
    const uuid = crypto.randomUUID();
    const waits = since !== undefined && { since };
    const opened = TaskAr.createByApp({ uuid, ...task, ...waits }, app, now);
    if (!opened.ok) return opened;
    const { value } = opened;
    return ok({
      ...{ taskId: value.uuid, changed: value, openedFor: value.doerIds },
    });
  }
  const openedFor = current.newcomers(said.personIds);
  // Отказ здесь один — «ничего не изменилось»: закрытых среди открытых нет.
  const restated = current.restate({ ...task, wasGoal }, now);
  const changed = restated.ok ? current : undefined;
  return ok({ taskId: current.uuid, changed, openedFor });
}
