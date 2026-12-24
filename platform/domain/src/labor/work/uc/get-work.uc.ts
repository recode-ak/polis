import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisErrors } from '../../../polis/contract';
import { GetProjectUcDef, ProjectErrors } from '../../../projects/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { WorkArDef } from '../work.ar';
import { WorkErrors } from '../work.errors';
import { WorkState } from '../work.state';
import { fullText, WorkSummaryFields } from '../work-fields';
import { TimeVo } from '../work-time';

const { projectId, model, parsedAt, retimedAt } = WorkState.entries;

/** Открыто всем, и гостю: ход проектов не скрывается. */
const GET_WORK = {
  name: 'getWork',
  label: 'Запись работы',
  description:
    'Одна запись целиком: что искали и отбросили, сколько времени ушло у человека и у агентов, сколько из него записано и другому проекту, какая модель и когда разобрала сессию и что из слов вырезано. Самого разговора здесь нет: он не выдаётся никому. Сумма времени по записям бывает больше сводки проекта: там общее время посчитано один раз. У скрытой автором слов нет, время и день скрытия остались.',
  type: 'query',
  aggregate: WorkArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({ workId: WorkSummaryFields.workId }),
  output: v.object({
    ...WorkSummaryFields,
    text: fullText,
    project: v.pipe(
      v.object({ projectId, name: GetProjectUcDef.output.entries.name }),
      v.description('Чья это работа'),
    ),
    time: v.pipe(TimeVo, v.description('Сколько ушло на эту работу')),
    model,
    parsedAt,
    retimedAt,
  }),
  errors: [
    WorkErrors.NOT_FOUND,
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
  ],
} as const;

export const GetWorkUcDef = UseCaseDef.define({
  ...GET_WORK,
  visible: true,
  calls: [GetProjectUcDef, GetUsersByIdsUcDef],
});

/**
 * Та же операция в договоре для других приложений: соседей он не знает. С
 * экрана — по просьбе: видимую, которую никто не зовёт, красит UI-11.
 */
export const ExternalGetWorkUcDef = UseCaseDef.define(GET_WORK);
