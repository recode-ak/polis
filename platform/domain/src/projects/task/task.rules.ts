import { AGENT } from '@polis/kernel';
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

const goalNotSubmitted = DomainRuleDef.define({
  name: 'goalNotSubmitted',
  label: 'Цель не ждёт приёмки',
  description:
    'В сданную вложенную цель задач не кладут: приёмка встала бы на готовой работе. Сначала её возвращают.',
  error: ProjectErrors.GOAL_WRONG_STATE,
  check: ({ goal }: GoalCtx) =>
    goal?.isSubmitted
      ? ProjectErrors.GOAL_WRONG_STATE.err({ step: 'submitted' })
      : ok(),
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

/** Откуда запрос: агент или приложение человека. */
type SentCtx = { readonly sender: { readonly app: string | undefined } };

const agentAlone = DomainRuleDef.define({
  name: 'agentAlone',
  label: 'Агент людей не зовёт',
  description:
    'Агент ставит задачу только себе, без людей: поручает людям человек.',
  error: ProjectErrors.BY_PERSON_ONLY,
  check: ({ sender, named }: SentCtx & Pick<AssigneeCtx, 'named'>) =>
    sender.app === AGENT && named.length > 0
      ? ProjectErrors.BY_PERSON_ONLY.err()
      : ok(),
});

const peopleNamed = DomainRuleDef.define({
  name: 'peopleNamed',
  label: 'Сказано, кому поручить',
  description: 'Без людей задачу ставит только агент.',
  error: TaskErrors.PEOPLE_ABSENT,
  check: ({ sender, named }: SentCtx & Pick<AssigneeCtx, 'named'>) =>
    sender.app !== AGENT && named.length === 0
      ? TaskErrors.PEOPLE_ABSENT.err()
      : ok(),
});

const agentTask = DomainRuleDef.define({
  name: 'agentTask',
  label: 'Агент ведёт только задачи без людей',
  description:
    'Порученную людям меняет и отменяет человек. Поручили людям задачу агента — агент её больше не ведёт.',
  error: ProjectErrors.BY_PERSON_ONLY,
  check: ({ sender, task }: SentCtx & { readonly task: ReadonlyAr<TaskAr> }) =>
    sender.app === AGENT && !task.isOfAgent
      ? ProjectErrors.BY_PERSON_ONLY.err()
      : ok(),
});

/** Кто выполняет: агент действует за него. */
export type CompleteCtx = SentCtx & {
  readonly task: ReadonlyAr<TaskAr>;
  /** Нет — зовёт приложение, без человека. */
  readonly by: string | undefined;
};

const agentCompletes = DomainRuleDef.define({
  name: 'agentCompletes',
  label: 'Агент выполняет свою задачу или задачу поручившего',
  description:
    'Без людей — или ту, где исполнитель — человек, за которого он действует, и больше никто не назван. Остальные закрывают люди.',
  error: ProjectErrors.BY_PERSON_ONLY,
  check: ({ sender, task, by }: CompleteCtx) =>
    sender.app !== AGENT ||
    task.isOfAgent ||
    (by !== undefined && task.isOnlyOn(by))
      ? ok()
      : ProjectErrors.BY_PERSON_ONLY.err(),
});

/** Задача, из которой делают цель; `grown` — цель, которой она уже стала. */
export type GrowCtx = {
  readonly task: ReadonlyAr<TaskAr>;
  /** Нет, а задача закрыта ею, — запись цели сорвалась: её заводят снова. */
  readonly grown: ReadonlyAr<ProjectAr> | undefined;
};

const canGrow = DomainRuleDef.define({
  name: 'canGrow',
  label: 'Целью ещё не стала',
  description:
    'Целью делают открытую задачу, и ждущую. Стала, а самой цели нет — запись сорвалась, и повтор её заводит; цель есть, хоть закрытая или в другом полисе, — отказ с ней.',
  error: TaskErrors.CLOSED,
  check: ({ task, grown }: GrowCtx) =>
    task.isOpen || (task.becameId !== undefined && !grown)
      ? ok()
      : TaskErrors.CLOSED.err(task.ending()),
});

const notInGoal = DomainRuleDef.define({
  name: 'notInGoal',
  label: 'Задача в «Текущих»',
  description:
    'Из задачи, лежащей в цели, цель не делают: вложенную заводят отдельно, addGoal.',
  error: TaskErrors.INSIDE_GOAL,
  check: ({ task: { goalId } }: Pick<GrowCtx, 'task'>) =>
    goalId === undefined ? ok() : TaskErrors.INSIDE_GOAL.err({ goalId }),
});

export const TaskRules = RulesDef.define({
  name: 'task',
  label: 'Правила задач',
  description:
    'Кому поручают, что ведёт агент, куда кладут, какой id можно дать и из какой задачи делают цель.',
  rules: {
    ...{ idFree, goalNotProject, goalIsHere, goalOpen },
    ...{ goalNotSubmitted, assigneeIsHere },
    ...{ agentAlone, peopleNamed, agentTask, agentCompletes },
    ...{ canGrow, notInGoal },
  },
});
