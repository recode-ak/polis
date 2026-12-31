import type {
  CloseAppTaskUcDef,
  OpenAppTaskUcDef,
} from '@polis/domain/projects/contract';
import type { RoundAr } from '@polis/domain/questionnaires';
import type { DomainError, InputOf, Result, Timestamp } from 'dmg-core';
import type { Logger } from 'dmg-core/app';

/** Просьба «Проектам» об одной задаче. */
type AskTask<I> = (input: I) => Promise<Result<unknown, DomainError>>;

/** Что просить у «Проектов»; `open` нет — новых задач не открывать. */
export type TaskAsks = {
  readonly open?: AskTask<InputOf<typeof OpenAppTaskUcDef>> | undefined;
  readonly close: AskTask<InputOf<typeof CloseAppTaskUcDef>>;
};

/**
 * Доводит задачи записанного круга до того, что в нём сказано, и отмечает
 * каждую. `false` — не вышло: сделанное отмечено, причина в журнале сервиса,
 * остальное доведёт прогон `closeDueRounds`. Открытие и закрытие друг друга не
 * ждут: сорвалось одно — другое идёт.
 */
export async function settleTasks(
  { round, logger }: { readonly round: RoundAr; readonly logger: Logger },
  { open, close }: TaskAsks,
  at: Timestamp,
): Promise<boolean> {
  const { polisId, expiresAt } = round;
  const opened = await askEach(
    open ? round.tasksToOpen(at) : [],
    ({ askedId }) => askedId,
    async ({ askedId: key, personId, task }) => {
      const personIds = [personId];
      return open?.({ ...task, key, polisId, personIds, expiresAt });
    },
  );
  const closed = await askEach(
    round.tasksToClose(),
    ({ asked: { askedId } }) => askedId,
    ({ asked: { askedId: key, task }, outcome }) =>
      close({ kind: task.kind, key, outcome }),
  );
  round.markTasks(opened.done, 'open', at);
  round.markTasks(closed.done, 'closed', at);
  for (const { failed } of [opened, closed]) {
    if (failed) warnLagging(logger, round, failed);
  }
  return !opened.failed && !closed.failed;
}

/** Круг записан, а задача отстала. Людей не называем: журнал читают не все. */
export function warnLagging(
  logger: Logger,
  { uuid }: RoundAr,
  { code }: DomainError,
): void {
  logger.warn('questionnaires', `Задачи круга ${uuid} отстали: ${code}`);
}

/** По одной: задачи лежат в одном файле. До первой неудачи. */
async function askEach<T>(
  items: readonly T[],
  idOf: (item: T) => string,
  ask: (item: T) => Promise<Result<unknown, DomainError> | undefined>,
) {
  const done: string[] = [];
  for (const item of items) {
    const res = await ask(item);
    if (res && !res.ok) return { done, failed: res.error };
    done.push(idOf(item));
  }
  return { done, failed: undefined };
}
