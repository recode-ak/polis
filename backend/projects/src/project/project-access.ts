import type {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  Acceptors,
  Company,
  GoalTree,
  type ProjectAr,
  ProjectErrors,
} from '@polis/domain/projects';
import { AGENT, type PersonAuthor } from '@polis/kernel';
import { type OutputOf, ok, type Result } from 'dmg-core';
import type { Trace } from 'dmg-core/app';
import type { ProjectRepo } from './project.repo';

/** Вопрос «Полису» об одном полисе; задаёт его сама операция. */
export type Ask<Answer, E> = (input: {
  polisId: string;
}) => Promise<Result<Answer, E>>;

type Sender = {
  readonly ownerApp: string | undefined;
  readonly app: string | undefined;
};

/** Хозяин полиса и приложение, подписавшее запрос: имя — на его слово. */
export const senderOf = (
  { ownerApp }: Pick<OutputOf<typeof GetPolisUcDef>, 'ownerApp'>,
  trace: Trace,
): Sender => ({ ownerApp, app: trace.channel?.name });

/** Кого записать автором: агент действует за человека, и запись это помнит. */
export const personAuthor = ({ app }: Sender, uuid: string): PersonAuthor =>
  app === AGENT ? { by: uuid, agent: true } : uuid;

/** Контекст прав команды над проектом: `canOrganize` и `canManage`. */
export type ProjectAccess = {
  readonly project: ProjectAr;
  /** Дела полиса, где стоит это: права вложенной цели идут и сверху. */
  readonly tree: GoalTree;
  /** Те же дела, что в дереве, и само это: их можно менять. */
  readonly placed: readonly ProjectAr[];
  readonly company: Company;
  /** Кто ведёт управляющий полис и откуда запрос — правилу `sentByPolisOwner`. */
  readonly sender: Sender;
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
 * Дело и все дела вокруг — одним чтением: меняют те же экземпляры, что видит
 * дерево, и `saveAll` не получит одно дело дважды.
 */
export async function placedAround(repo: ProjectRepo, projectId: string) {
  const found = await repo.findById(projectId);
  if (!found) return ProjectErrors.NOT_FOUND.err({ projectId });
  const placed = await repo.findByPolis(found.polisId);
  const project = placed.find(({ uuid }) => uuid === projectId) ?? found;
  return ok({ project, placed, tree: new GoalTree(placed) });
}

/**
 * Дело и полис, который им управляет, — контекст прав всех команд над ним: у
 * проекта это его свой полис, у цели — тот, где она стоит. Выбирают его только
 * здесь. «Полис» спрашивает сама операция (`askPolis`): вызов соседа остаётся в
 * её `this.call`.
 */
export async function projectAccess<E>(
  repo: ProjectRepo,
  projectId: string,
  trace: Trace,
  askPolis: Ask<OutputOf<typeof GetPolisUcDef>, E>,
) {
  const around = await placedAround(repo, projectId);
  if (!around.ok) return around;
  const { project } = around.value;
  const polisId = project.ownPolisId ?? project.polisId;
  const polis = await askPolis({ polisId });
  if (!polis.ok) return polis;
  const { inside } = polis.value;
  const company = new Company(polis.value);
  const sender = senderOf(polis.value, trace);
  return ok({ ...around.value, polisId, inside, company, sender });
}

/** Дело и полис, где оно стоит. */
export type PlaceAccess = Omit<ProjectAccess, 'polisId'>;

/**
 * Дело и полис, где оно стоит, — для того, что делают только с целью: дать
 * свой полис, переместить. `projectAccess` не годится: проекту он дал бы уже
 * его свой полис, и повторивший услышал бы «нет прав» вместо «уже проект».
 */
export async function placeAccess<E>(
  repo: ProjectRepo,
  projectId: string,
  trace: Trace,
  askPolis: Ask<OutputOf<typeof GetPolisUcDef>, E>,
) {
  const around = await placedAround(repo, projectId);
  if (!around.ok) return around;
  const { project } = around.value;
  const polis = await askPolis({ polisId: project.polisId });
  if (!polis.ok) return polis;
  const { inside } = polis.value;
  const sender = senderOf(polis.value, trace);
  const company = new Company(polis.value);
  return ok({ ...around.value, company, inside, sender });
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
  trace: Trace,
  askPolis: Ask<OutputOf<typeof GetPolisUcDef>, E>,
  askParticipants: Ask<OutputOf<typeof GetParticipantsUcDef>, P>,
) {
  const access = await projectAccess(repo, projectId, trace, askPolis);
  if (!access.ok) return access;
  const { company, polisId, project, tree } = access.value;
  const acceptor = tree.acceptorOf(project);
  const acceptorId = acceptor?.isNamed ? acceptor.personId : undefined;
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
