import type { Asked, RoundAr } from '@polis/domain/questionnaires';
import { CoreErrors, ok, type Result, type Timestamp } from 'dmg-core';
import type { UnitOfWork } from 'dmg-core/app';

/** Просьба «Проектам» об одной задаче; чем она кончилась — в их журнале. */
type AskTask = (asked: Asked) => Promise<Result<unknown, unknown>>;

/** Что просить у «Проектов»; `open` нет — новых задач не открывать. */
export type TaskAsks = {
  readonly open?: AskTask | undefined;
  readonly close: AskTask;
};

/**
 * Доводит задачи записанного круга до того, что в нём сказано, и отмечает
 * каждую. Не вышло — сделанное отмечено, а ответ велит повторить: круг уже
 * записан, и доведёт его повтор.
 */
export async function settleTasks(
  { round, uow }: { readonly round: RoundAr; readonly uow: UnitOfWork },
  { open, close }: TaskAsks,
  at: Timestamp,
) {
  const opened = open ? await askEach(round.tasksToOpen(), open) : NONE;
  round.markTasks(opened.done, 'open', at);
  const closed = opened.failed
    ? NONE
    : await askEach(round.tasksToClose(), close);
  round.markTasks(closed.done, 'closed', at);
  if (!opened.failed && !closed.failed) return ok();
  const saved = await uow.commit();
  if (!saved.ok) return saved;
  return CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'projects' });
}

const NONE = { done: [], failed: false } as const;

/** По одной: задачи лежат в одном файле. До первой неудачи. */
async function askEach(asked: readonly Asked[], ask: AskTask) {
  const done: string[] = [];
  for (const each of asked) {
    const { ok: isDone } = await ask(each);
    if (!isDone) return { done, failed: true };
    done.push(each.askedId);
  }
  return { done, failed: false };
}
