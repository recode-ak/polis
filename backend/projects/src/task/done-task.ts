import { type TaskAr, TaskErrors } from '@polis/domain/projects';
import { ok } from 'dmg-core';
import type { Trace } from 'dmg-core/app';
import type { TaskRepo } from './task.repo';

/** Задача, которую закрыл человек: у неё бывают слова о сделанном. */
export type DoneTask = {
  readonly task: TaskAr;
  /** Откуда запрос — правилу `byPerson`. */
  readonly sender: { readonly app: string | undefined };
};

/**
 * Слов у задачи быть не может — отказ до права: иначе он звучал бы как «чужое».
 * Полиса и его хозяина не спрашивают: слова правит закрывший, где бы он ни был.
 */
export async function doneTask(repo: TaskRepo, taskId: string, trace: Trace) {
  const task = await repo.findById(taskId);
  if (!task) return TaskErrors.NOT_FOUND.err({ taskId });
  const done = task.ensureDone();
  return done.ok ? ok({ task, sender: { app: trace.channel?.name } }) : done;
}
