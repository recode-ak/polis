import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisErrors } from '../../../polis/contract';
import { GetProjectUcDef, ProjectErrors } from '../../../projects/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { WorkArDef } from '../work.ar';
import { WorkState } from '../work.state';
import { PeriodFields, WorkSummaryFields } from '../work-fields';

/** Открыто всем, и гостю: ход проектов не скрывается. */
const LIST_WORK = {
  name: 'listWork',
  label: 'Записи работы проекта',
  description:
    'Записи работы проекта, новые сверху: кто, когда, тема, что изменилось и что мешает. Их составила модель по сессиям агентов — это не приёмка: что принято, сказано в самом проекте. Запись появляется, когда сессия затихла, — до того работы здесь нет. Промежуток выбирает по концу работы: начатая раньше from и законченная после него — входит целиком. Скрытая автором — без слов, с днём скрытия; по теме её не найти. Время и подробности — в самой записи. Пусто — за промежуток ничего не записано.',
  type: 'query',
  aggregate: WorkArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({
    projectId: WorkState.entries.projectId,
    ...PeriodFields,
    topic: v.pipe(
      v.optional(v.string()),
      v.description(
        'Только эта тема; регистр и лишние пробелы не важны. Нет — все, и записи без темы',
      ),
    ),
  }),
  output: v.array(v.object(WorkSummaryFields)),
  errors: [ProjectErrors.NOT_FOUND, PolisErrors.NOT_FOUND],
} as const;

export const ListWorkUcDef = UseCaseDef.define({
  ...LIST_WORK,
  visible: true,
  calls: [GetProjectUcDef, GetUsersByIdsUcDef],
});

/**
 * Та же операция в договоре для других приложений: соседей он не знает. С
 * экрана — по просьбе: видимую, которую никто не зовёт, красит UI-11.
 */
export const ExternalListWorkUcDef = UseCaseDef.define(LIST_WORK);
