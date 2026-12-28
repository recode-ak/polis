import type {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  type Acceptors,
  Company,
  type GoalTree,
  type ProjectAr,
} from '@polis/domain/projects';
import type { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import {
  type DomainError,
  type OutputOf,
  ok,
  type ReadonlyAr,
  type Result,
} from 'dmg-core';
import { type Ask, acceptorsOf } from './project-access';
import { ProjectManagers } from './project-manager';
import { shownClosing, signed } from './project-view';

type Goal = ReadonlyAr<ProjectAr>;

/** По чему собирают строки вложенных: дела вокруг и люди полиса. */
export type NestedView = {
  readonly tree: GoalTree;
  readonly managers: ProjectManagers;
  readonly acceptors: Acceptors;
  readonly names: PeopleNames;
};

/** О каких вложенных спросили, где они стоят и что вокруг. */
export type NestedGoals = {
  readonly polisId: string;
  readonly goals: readonly Goal[];
  readonly tree: GoalTree;
};

/** Вложенная цель в ответе: одна и та же во всех чтениях; у верхней её нет. */
export function nestedRow(
  goal: Goal,
  { tree, managers, acceptors, names }: NestedView,
) {
  const said = goal.nestedDetails();
  if (!said) return undefined;
  const { managerId, closed, submission, returned, acceptance, ...row } = said;
  const named = tree.namedOf(goal);
  return {
    ...row,
    ...managers.of({ managerId }),
    customer: tree.customerOf(goal),
    submission: signed(submission, names),
    returned: signed(returned, names),
    acceptance: signed(acceptance, names),
    closed: shownClosing(closed, names),
    goals: tree.count(goal.uuid),
    within: tree
      .outside(goal)
      .map(({ uuid, name }) => ({ projectId: uuid, name })),
    acceptors: acceptors
      .deciding(tree.acceptorOf(goal))
      .map((personId) => names.person(personId)),
    acceptor: named && {
      ...names.person(named.personId),
      projectId: named.projectId,
    },
  };
}

/** Кого строка вложенной называет по имени. */
export const peopleOfNested = (
  goal: Goal,
  { tree, acceptors }: Pick<NestedView, 'tree' | 'acceptors'>,
): readonly string[] => {
  const named = tree.namedOf(goal);
  return [
    ...goal.peopleIds(),
    ...acceptors.deciding(tree.acceptorOf(goal)),
    ...(named ? [named.personId] : []),
  ];
};

/**
 * Полис, участники и имена для строк. Спрашивает сама операция: вызов соседа
 * остаётся в её `this.call`.
 */
export async function nestedView<E, P, U extends DomainError>(
  { polisId, goals, tree }: NestedGoals,
  askPolis: Ask<OutputOf<typeof GetPolisUcDef>, E>,
  askParticipants: Ask<OutputOf<typeof GetParticipantsUcDef>, P>,
  askPeople: (input: {
    userIds: string[];
  }) => Promise<Result<OutputOf<typeof GetUsersByIdsUcDef>, U>>,
) {
  const polis = await askPolis({ polisId });
  if (!polis.ok) return polis;
  const named = goals.map((goal) => tree.namedOf(goal)?.personId);
  const acceptors = await acceptorsOf(
    new Company(polis.value),
    polisId,
    named.find((id) => id !== undefined),
    askParticipants,
  );
  if (!acceptors.ok) return acceptors;
  const around = { tree, acceptors: acceptors.value };
  const people = goals.flatMap((goal) => peopleOfNested(goal, around));
  const res = PeopleAnswer.names(
    await askPeople({ userIds: [...new Set(people)] }),
  );
  if (!res.ok) return res;
  const { names } = res.value;
  const managers = new ProjectManagers(polis.value, names);
  return ok({ view: { ...around, managers, names } });
}

/** Строки в порядке, в котором цели нашлись. */
export const nestedRows = (goals: readonly Goal[], view: NestedView) =>
  goals.flatMap((goal) => nestedRow(goal, view) ?? []);
