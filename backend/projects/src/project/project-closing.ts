import type { ClosePolisUcDef } from '@polis/domain/polis/contract';
import type { ProjectAr, TaskAr } from '@polis/domain/projects';
import type { Happened } from '@polis/kernel';
import {
  type InputOf,
  type OutputOf,
  ok,
  type ReadonlyAr,
  type Result,
} from 'dmg-core';
import type { TaskRepo } from '../task/task.repo';
import type { ProjectRepo } from './project.repo';
import type { ProjectAccess } from './project-access';

/**
 * Контекст правил `insideClosed` — дела, что стоят в своём полисе проекта, и
 * задачи управляющего полиса — и `polisOwnerNamed`: день события.
 */
export type Within = {
  readonly within: readonly ReadonlyAr<ProjectAr>[];
  readonly tasks: readonly TaskAr[];
  readonly happened?: Happened;
};

/** Контекст правила `insideClosed` у вложенной цели. */
export type InsideGoal = Omit<Within, 'happened'>;

/** Что стоит внутри вложенной цели, когда её сдают и принимают. */
export async function insideGoal(
  { taskRepo }: { readonly taskRepo: TaskRepo },
  { project, tree, polisId }: ProjectAccess,
) {
  const tasks = await taskRepo.findByPolis(polisId);
  return ok({ within: tree.inside(project.uuid), tasks });
}

/** У цели своего полиса нет: дел внутри неё не бывает, только задачи. */
export async function withinOf(
  repos: { readonly projectRepo: ProjectRepo; readonly taskRepo: TaskRepo },
  { project: { ownPolisId }, polisId }: ProjectAccess,
  happened: Happened | undefined,
) {
  const { projectRepo, taskRepo } = repos;
  const within = ownPolisId ? await projectRepo.findByPolis(ownPolisId) : [];
  const tasks = await taskRepo.findByPolis(polisId);
  return ok({ within, tasks, happened });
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
