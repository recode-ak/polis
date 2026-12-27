import type {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  Company,
  PolisPeople,
  type TaskAr,
  TaskErrors,
} from '@polis/domain/projects';
import { type OutputOf, ok } from 'dmg-core';
import type { Trace } from 'dmg-core/app';
import {
  type Ask,
  type ProjectAccess,
  senderOf,
} from '../project/project-access';
import type { TaskRepo } from './task.repo';

/** Контекст права `canCancel` и правила `sentByPolisOwner`. */
export type TaskAccess = Pick<ProjectAccess, 'company' | 'sender'> & {
  readonly task: TaskAr;
};

/** Контекст прав `canComplete` и `canDecline`: ещё и кто сейчас в полисе. */
export type AssigneeAccess = TaskAccess & { readonly people: PolisPeople };

/**
 * Задача и полис, в «Текущих» которого она лежит. «Полис» спрашивает сама
 * операция (`askPolis`): вызов соседа остаётся в её `this.call`.
 */
export async function taskAccess<E>(
  repo: TaskRepo,
  taskId: string,
  trace: Trace,
  askPolis: Ask<OutputOf<typeof GetPolisUcDef>, E>,
) {
  const task = await repo.findById(taskId);
  if (!task) return TaskErrors.NOT_FOUND.err({ taskId });
  const polis = await askPolis({ polisId: task.polisId });
  if (!polis.ok) return polis;
  const company = new Company(polis.value);
  return ok({ task, company, sender: senderOf(polis.value, trace) });
}

/** То же и нынешние люди полиса, с участниками. */
export async function assigneeAccess<E, P>(
  repo: TaskRepo,
  taskId: string,
  trace: Trace,
  askPolis: Ask<OutputOf<typeof GetPolisUcDef>, E>,
  askParticipants: Ask<OutputOf<typeof GetParticipantsUcDef>, P>,
) {
  const access = await taskAccess(repo, taskId, trace, askPolis);
  if (!access.ok) return access;
  const { company, task } = access.value;
  const res = await askParticipants({ polisId: task.polisId });
  if (!res.ok) return res;
  const people = new PolisPeople(company, res.value.participants);
  return ok({ ...access.value, people });
}
