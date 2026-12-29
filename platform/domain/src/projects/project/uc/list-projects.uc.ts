import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { PastProgress } from '../past-stages';
import { ProjectArDef } from '../project.ar';
import { ProjectState } from '../project.state';
import { ListedProjectVo } from '../project-summary';

/** Открыто всем, и гостю: ход проектов не скрывается. */
const LIST_PROJECTS = {
  name: 'listProjects',
  label: 'Проекты компании',
  description:
    'Все проекты компании, и закрытые, в порядке заведения; цели, стоящие внутри других, — не здесь, а в listNestedGoals: заказчик, кто ведёт, срок, счёт целей, стоящих прямо внутри, открыт проект или чем закончен. Цели из «Текущих» — здесь же, с current; одни они, вместе с задачами, — getCurrent. Прошёл ли срок, решает клиент: день у каждого свой. Назван человек, personId, — только цели, где есть его задача, в самой или глубже.',
  type: 'query',
  aggregate: ProjectArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({
    polisId: ProjectState.entries.polisId,
    personId: v.pipe(
      v.optional(F.uuid('человека')),
      v.description(
        'Только цели, где есть задача этого человека, в самой или во вложенных на любой глубине, открытая или закрытая: он её исполнитель или назван в ней приложением; предложили, но не взял, или отказался — не в счёт. Нет — все дела',
      ),
    ),
  }),
  output: v.array(ListedProjectVo),
  errors: [PolisErrors.NOT_FOUND],
  visible: true,
} as const;

export const ListProjectsUcDef = UseCaseDef.define({
  ...LIST_PROJECTS,
  output: v.array(v.object({ ...ListedProjectVo.entries, ...PastProgress })),
  calls: [GetPolisUcDef, GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalListProjectsUcDef = UseCaseDef.define(LIST_PROJECTS);
