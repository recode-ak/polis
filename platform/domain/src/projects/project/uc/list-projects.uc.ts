import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectState, StageFields } from '../project.state';
import { ProjectSummaryFields } from '../project-summary';

const NextDueVo = v.object({
  stage: StageFields.stage,
  name: StageFields.name,
  due: v.pipe(StageFields.due, v.description('Срок стадии, день')),
  firstDue: v.pipe(
    StageFields.due,
    v.description('Первый срок этой стадии: не тот же — переносили'),
  ),
});

/** Открыто всем, и гостю: ход проектов не скрывается. */
const LIST_PROJECTS = {
  name: 'listProjects',
  label: 'Проекты компании',
  description:
    'Все проекты компании, и закрытые, в порядке заведения: заказчик, кто ведёт, сколько стадий принято из скольких и сколько добавили, убрали и разделили, ближайший срок, день последнего хода и последней приёмки, открыт проект или чем закончен. Стадии и репозитории — в самом проекте. Прошёл ли срок, решает клиент: день у каждого свой.',
  type: 'query',
  aggregate: ProjectArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({ polisId: ProjectState.entries.polisId }),
  output: v.array(
    v.object({
      ...ProjectSummaryFields,
      nextDue: v.pipe(
        v.optional(NextDueVo),
        v.description(
          'Стадия с самым ранним сроком среди непринятых, и с прошедшим; нет — сроков не называли, всё принято или проект закрыт',
        ),
      ),
    }),
  ),
  errors: [PolisErrors.NOT_FOUND],
} as const;

export const ListProjectsUcDef = UseCaseDef.define({
  ...LIST_PROJECTS,
  visible: true,
  calls: [GetPolisUcDef, GetUsersByIdsUcDef],
});

/**
 * Та же операция в договоре для других приложений: соседей он не знает. С
 * экрана — по просьбе: видимую, которую никто не зовёт, красит UI-11.
 */
export const ExternalListProjectsUcDef = UseCaseDef.define(LIST_PROJECTS);
