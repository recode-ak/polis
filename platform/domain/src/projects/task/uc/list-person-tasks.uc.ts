import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ListPolisesUcDef } from '../../../polis/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { TaskArDef } from '../task.ar';
import { AppTaskFields } from '../task.state';
import { TaskSummaryFields } from '../task-summary';

/** Открыто всем, и гостю: поручения не скрываются. */
const LIST_PERSON_TASKS = {
  name: 'listPersonTasks',
  label: 'Задачи человека',
  description:
    'Открытые задачи человека по всем полисам, давно ждущие первыми: active — он исполнитель; waiting — его назвали в списке, он не отказался и может взять, takeTask. open — открыло приложение, app, и закроет тоже оно. Назвали приложение, app, — только его задачи; незнакомое — пустой список. Взял другой или отказался сам — её здесь нет. Закрытых тоже нет: они — в истории. Ушёл ли он из полиса, список не говорит — это скажет getTask. Прошёл ли срок, решает клиент: день у каждого свой.',
  type: 'query',
  aggregate: TaskArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({
    personId: F.uuid('человека'),
    app: v.pipe(
      v.optional(AppTaskFields.name),
      v.description('Только задачи этого приложения; нет — все'),
    ),
  }),
  output: v.array(v.object(TaskSummaryFields)),
  errors: [],
  visible: true,
} as const;

export const ListPersonTasksUcDef = UseCaseDef.define({
  ...LIST_PERSON_TASKS,
  calls: [ListPolisesUcDef, GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalListPersonTasksUcDef =
  UseCaseDef.define(LIST_PERSON_TASKS);
