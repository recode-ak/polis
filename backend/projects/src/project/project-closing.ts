import type { ClosePolisUcDef } from '@polis/domain/polis/contract';
import type { ProjectAr } from '@polis/domain/projects';
import type { Happened } from '@polis/kernel';
import { type InputOf, type OutputOf, ok, type Result } from 'dmg-core';
import type { ProjectRepo } from './project.repo';
import type { ProjectAccess } from './project-access';

/**
 * Контекст правил `insideClosed` — дела, что стоят в своём полисе проекта, — и
 * `polisOwnerNamed`: день события.
 */
export type Within = {
  readonly within: readonly ProjectAr[];
  readonly happened?: Happened;
};

/** У цели своего полиса нет — внутри неё ничего не стоит. */
export async function withinOf(
  repo: ProjectRepo,
  { project: { ownPolisId } }: ProjectAccess,
  happened: Happened | undefined,
) {
  const within = ownPolisId ? await repo.findByPolis(ownPolisId) : [];
  return ok({ within, happened });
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
