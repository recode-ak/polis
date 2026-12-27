import { DomainRuleDef, ok, type ReadonlyAr, RulesDef } from 'dmg-core';
import type { PolisPeople } from '../project/company';
import type { ProjectAr } from '../project/project.ar';
import { ProjectErrors } from '../project/project.errors';
import type { TaskAr } from './task.ar';
import { TaskErrors } from './task.errors';

/** Id, который дало приложение, и что по нему уже есть. */
export type TaskIdCtx = {
  /** Нет — id даст сервер. */
  readonly taskId: string | undefined;
  readonly same: ReadonlyAr<TaskAr> | undefined;
  /** По id уже есть история: он может быть и у полиса, и у проекта. */
  readonly recorded: boolean;
};

const idFree = DomainRuleDef.define({
  name: 'idFree',
  label: 'Id свободен',
  description:
    'С названным id ещё нет ни задачи, ни полиса, ни проекта: история ищет по одному id.',
  error: TaskErrors.ID_TAKEN,
  check: ({ taskId, same, recorded }: TaskIdCtx) =>
    taskId !== undefined && (same || recorded)
      ? TaskErrors.ID_TAKEN.err({ taskId })
      : ok(),
});

/** Цель, куда кладут задачу; нет — «Текущие», и правила цели молчат. */
export type GoalCtx = { readonly goal: ReadonlyAr<ProjectAr> | undefined };

const goalNotProject = DomainRuleDef.define({
  name: 'goalNotProject',
  label: 'Названа цель, а не проект',
  description:
    'У проекта свой полис: задачу ставят там, и закрытый проект — не цель.',
  error: ProjectErrors.HAS_OWN_POLIS,
  check: ({ goal }: GoalCtx) =>
    goal?.ownPolisId
      ? ProjectErrors.HAS_OWN_POLIS.err({ ownPolisId: goal.ownPolisId })
      : ok(),
});

const goalIsHere = DomainRuleDef.define({
  name: 'goalIsHere',
  label: 'Цель стоит в полисе задачи',
  description: 'В цель другого полиса задачу не кладут.',
  error: TaskErrors.GOAL_ELSEWHERE,
  check: ({ goal, polisId }: GoalCtx & { readonly polisId: string }) =>
    goal && goal.polisId !== polisId
      ? TaskErrors.GOAL_ELSEWHERE.err({ polisId: goal.polisId })
      : ok(),
});

const goalOpen = DomainRuleDef.define({
  name: 'goalOpen',
  label: 'Цель открыта',
  description: 'В закрытую цель задач не кладут.',
  error: ProjectErrors.CLOSED,
  check: ({ goal }: GoalCtx) =>
    goal && !goal.isOpen ? ProjectErrors.CLOSED.err(goal.ending()) : ok(),
});

/** Кому поручают и кто сейчас в полисе. */
export type AssigneeCtx = {
  /** Исполнитель или весь список; пусто — людей не называют, правило молчит. */
  readonly named: readonly string[];
  readonly people: PolisPeople;
};

const assigneeIsHere = DomainRuleDef.define({
  name: 'assigneeIsHere',
  label: 'Названные — члены или участники полиса',
  description:
    'Поручить можно любому члену полиса, и себе, и нынешнему участнику; постороннему и ушедшему — нет. Назван список — так о каждом в нём.',
  error: TaskErrors.PERSON_NOT_HERE,
  check: ({ named, people }: AssigneeCtx) => {
    const personId = named.find((id) => !people.includes(id));
    return personId === undefined
      ? ok()
      : TaskErrors.PERSON_NOT_HERE.err({ personId });
  },
});

export const TaskRules = RulesDef.define({
  name: 'task',
  label: 'Правила задач',
  description: 'Кому поручают, куда кладут и какой id можно дать.',
  rules: { idFree, goalNotProject, goalIsHere, goalOpen, assigneeIsHere },
});
