import type { ClosePolisUcDef } from '@polis/domain/polis/contract';
import type { ProjectAr, TaskAr } from '@polis/domain/projects';
import type { Happened, RecordAuthor } from '@polis/kernel';
import {
  type InputOf,
  type OutputOf,
  ok,
  type ReadonlyAr,
  type Result,
} from 'dmg-core';
import type { UnitOfWork } from 'dmg-core/app';
import { inOneWrite } from '../one-write';
import type { TaskRepo } from '../task/task.repo';
import type { ProjectRepo } from './project.repo';
import type { ProjectAccess } from './project-access';

/**
 * Контекст правил `insideClosed` — дела, что стоят в своём полисе проекта или
 * внутри цели, и задачи управляющего полиса — и `polisOwnerNamed`: день события.
 */
export type Within = {
  readonly within: readonly ProjectAr[];
  readonly tasks: readonly TaskAr[];
  readonly happened?: Happened;
};

/** То же, когда дело останавливают: вложенные уходят вместе с ним. */
export type StopsWithin = Within & { readonly stopsInner: true };

/** Контекст правила `insideClosed` у вложенной цели. */
export type InsideGoal = {
  readonly within: readonly ReadonlyAr<ProjectAr>[];
  readonly tasks: readonly TaskAr[];
};

/** Что стоит внутри вложенной цели, когда её сдают и принимают. */
export async function insideGoal(
  { taskRepo }: { readonly taskRepo: TaskRepo },
  { project, tree, polisId }: ProjectAccess,
) {
  const tasks = await taskRepo.findByPolis(polisId);
  return ok({ within: tree.inside(project.uuid), tasks });
}

/** У проекта внутри — дела его полиса, у цели — вложенные на любой глубине. */
export async function withinOf(
  repos: { readonly projectRepo: ProjectRepo; readonly taskRepo: TaskRepo },
  { project: { uuid, ownPolisId }, tree, placed, polisId }: ProjectAccess,
  happened: Happened | undefined,
) {
  const { projectRepo, taskRepo } = repos;
  // Из того же чтения, что и дерево: вложенные уйдут в запись вместе с делом.
  const below = tree
    .below(uuid)
    .flatMap((goal) => placed.find((one) => one.uuid === goal.uuid) ?? []);
  const within = ownPolisId ? await projectRepo.findByPolis(ownPolisId) : below;
  const tasks = await taskRepo.findByPolis(polisId);
  return ok({ within, tasks, happened });
}

/**
 * Останавливает открытые вложенные вместе с целью и готовит их к записи: все
 * разом или ни одной (281), и автор у всех один. У проекта со своим полисом
 * внутри уже закрыто.
 */
export function stopWithin(
  project: ProjectAr,
  within: readonly ProjectAr[],
  by: RecordAuthor,
  { projectRepo: repo }: { readonly projectRepo: ProjectRepo },
  uow: UnitOfWork,
) {
  const inner = project.ownPolisId ? [] : within.filter((goal) => goal.isOpen);
  for (const goal of inner) {
    const res = goal.stopWith(project, by);
    if (!res.ok) return res;
  }
  const all = [project, ...inner];
  const batch = inOneWrite(repo, all);
  for (const one of all) uow.register(one, batch);
  return ok();
}

/**
 * Закрывает свой полис вслед за делом, у цели — ничего. Зовут последним, когда
 * дело уже закрылось и отказать не может: полисы «Полис» пишет сразу, дело —
 * после. Сбой между ними оставит дело открытым, а повтор закроет: закрытый
 * полис отвечает успехом.
 */
export async function closeOwnPolis<E>(
  project: ProjectAr,
  closePolis: (
    input: InputOf<typeof ClosePolisUcDef>,
  ) => Promise<Result<OutputOf<typeof ClosePolisUcDef>, E>>,
): Promise<Result<Partial<OutputOf<typeof ClosePolisUcDef>>, E>> {
  const { ownPolisId: polisId } = project;
  return polisId ? closePolis({ polisId, ...project.closing() }) : ok({});
}
