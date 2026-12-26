import type {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  Acceptors,
  Company,
  type ProjectAr,
  ProjectErrors,
} from '@polis/domain/projects';
import { type OutputOf, ok, type Result } from 'dmg-core';
import type { ProjectRepo } from './project.repo';

/** Вопрос «Полису» об одном полисе; задаёт его сама операция. */
type Ask<Answer, E> = (input: {
  polisId: string;
}) => Promise<Result<Answer, E>>;

/** Контекст прав команды над проектом: `canOrganize` и `canManage`. */
export type ProjectAccess = {
  readonly project: ProjectAr;
  readonly company: Company;
  /** Полис, который управляет делом. */
  readonly polisId: string;
  /** Кто стоит внутри него — правилу `insideClosed`. */
  readonly inside: OutputOf<typeof GetPolisUcDef>['inside'];
};

/** Контекст права `canAccept`. */
export type AcceptanceAccess = ProjectAccess & {
  readonly acceptors: Acceptors;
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
  askPolis: Ask<OutputOf<typeof GetPolisUcDef>, E>,
) {
  const project = await repo.findById(projectId);
  if (!project) return ProjectErrors.NOT_FOUND.err({ projectId });
  const polisId = project.ownPolisId ?? project.polisId;
  const polis = await askPolis({ polisId });
  if (!polis.ok) return polis;
  const { inside } = polis.value;
  return ok({ project, polisId, inside, company: new Company(polis.value) });
}

/**
 * Кто в полисе вправе принимать. Участников спрашивают, только когда есть о
 * ком: принимающий назван или его называют.
 */
export async function acceptorsOf<E>(
  company: Company,
  polisId: string,
  acceptorId: string | null | undefined,
  askParticipants: Ask<OutputOf<typeof GetParticipantsUcDef>, E>,
) {
  if (acceptorId === undefined || acceptorId === null) {
    return ok(new Acceptors(company, []));
  }
  const res = await askParticipants({ polisId });
  return res.ok ? ok(new Acceptors(company, res.value.participants)) : res;
}

/** Дело, управляющий им полис и кто в нём вправе принимать. */
export async function acceptanceAccess<E, P>(
  repo: ProjectRepo,
  projectId: string,
  askPolis: Ask<OutputOf<typeof GetPolisUcDef>, E>,
  askParticipants: Ask<OutputOf<typeof GetParticipantsUcDef>, P>,
) {
  const access = await projectAccess(repo, projectId, askPolis);
  if (!access.ok) return access;
  const { company, polisId, project } = access.value;
  const { acceptorId } = project;
  const acceptors = await acceptorsOf(
    company,
    polisId,
    acceptorId,
    askParticipants,
  );
  return acceptors.ok
    ? ok({ ...access.value, acceptors: acceptors.value })
    : acceptors;
}
