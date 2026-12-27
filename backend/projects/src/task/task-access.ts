import type {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  Company,
  type CreateTask,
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

/** Контекст прав автора и организатора и правила `sentByPolisOwner`. */
export type TaskAccess = Pick<ProjectAccess, 'company' | 'sender'> & {
  readonly task: TaskAr;
};

/** Контекст прав исполнителя и названных: ещё и кто сейчас в полисе. */
export type AssigneeAccess = TaskAccess & { readonly people: PolisPeople };

/** Кого называет ввод: исполнитель или список — правилу «здесь ли они». */
export const namedIn = ({
  assigneeId,
  personIds = [],
}: Pick<CreateTask, 'assigneeId' | 'personIds'>): readonly string[] =>
  assigneeId === undefined ? personIds : [assigneeId];

/**
 * Задача и полис, где она стоит, — вход всех действий людей над ней. «Полис» спрашивает сама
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
  // Раньше права: людям её не изменить, кем бы они ни были.
  if (task.app) return TaskErrors.OF_APP.err({ app: task.app.name });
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
