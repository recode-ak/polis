import { expectOk, testUuid } from 'dmg-core/testing';
import { GoalTree } from './goal-tree';
import { ProjectAr } from './project.ar';
import { LEADER, POLIS, T0, VERA } from './project.ar.fixture';

/** Чем цель отличается от обычной: ведёт её Вера, стоит она первой. */
type Extra = {
  readonly managerId?: string;
  readonly customer?: string;
  readonly order?: number;
  readonly check?: string;
  readonly at?: number;
};

/** Цель с id от имени: верхняя или внутри названной. */
export const goalOf = (
  name: string,
  outer?: ProjectAr,
  { managerId = VERA, customer, order = 1, check, at = T0 }: Extra = {},
): ProjectAr =>
  expectOk(
    ProjectAr.create(
      {
        ...{ uuid: testUuid(`goal-${name}`), polisId: POLIS, name },
        ...{ result: `готово: ${name}`, managerId, customer },
        ...(outer && {
          inside: {
            goal: { projectId: outer.uuid, name: outer.name },
            ...{ order, check },
          },
        }),
      },
      LEADER,
      at,
    ),
  );

/** Три уровня: проект с заказчиком, его часть и часть этой части. */
export const threeLevels = () => {
  const top = goalOf('Сайт', undefined, { customer: 'Клиника' });
  const middle = goalOf('Каталог', top);
  const deep = goalOf('Поиск', middle);
  // Порядок в файле — любой: внешняя бывает и после вложенной.
  return { top, middle, deep, tree: new GoalTree([deep, top, middle]) };
};

/** Вложенную довели до сдачи. */
export const submit = (goal: ProjectAr, at = T0): ProjectAr => {
  expectOk(goal.startGoal(VERA, at));
  expectOk(goal.submitGoal({ ready: 'Макет', where: 'figma' }, VERA, at));
  return goal;
};
