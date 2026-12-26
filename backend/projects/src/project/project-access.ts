import type { GetPolisUcDef } from '@polis/domain/polis/contract';
import { Company, type ProjectAr, ProjectErrors } from '@polis/domain/projects';
import { type OutputOf, ok, type Result } from 'dmg-core';
import type { ProjectRepo } from './project.repo';

/** Контекст прав команды над проектом: `canOrganize` и `canManage`. */
export type ProjectAccess = {
  readonly project: ProjectAr;
  readonly company: Company;
};

/**
 * Дело и полис, который им управляет, — контекст прав всех команд над ним: у
 * проекта это его свой полис, у цели — тот, где она стоит. Выбирают его только
 * здесь. «Полис» спрашивает сама операция (`askPolis`): вызов соседа остаётся в
 * её `this.call`.
 */
export async function projectAccess<E>(
  repo: ProjectRepo,
  projectId: string,
  askPolis: (input: {
    polisId: string;
  }) => Promise<Result<OutputOf<typeof GetPolisUcDef>, E>>,
) {
  const project = await repo.findById(projectId);
  if (!project) return ProjectErrors.NOT_FOUND.err({ projectId });
  const polisId = project.ownPolisId ?? project.polisId;
  const polis = await askPolis({ polisId });
  return polis.ok ? ok({ project, company: new Company(polis.value) }) : polis;
}
