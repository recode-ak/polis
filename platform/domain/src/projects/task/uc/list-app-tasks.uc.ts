import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ListPolisesUcDef } from '../../../polis/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { TaskArDef } from '../task.ar';
import { AppTaskFields } from '../task.state';
import { TaskDetailFields } from '../task-summary';

/** Открыто всем, и гостю: имя приложения — отбор, а не право. */
const LIST_APP_TASKS = {
  name: 'listAppTasks',
  label: 'Открытые задачи приложения',
  description:
    'Все открытые задачи, которые открыло приложение, по всем полисам, давно ждущие первыми, по app.since: кого зовёт — people, о чём — app с видом, ключом и refs. Назвали вид, kind, — только его. Спросить можно о любом приложении; незнакомое приложение или вид — пустой список. Закрытых здесь нет: они — в listTasks полиса и в истории. left и vacant всегда false: состоит ли человек в полисе, у таких задач не спрашивают.',
  type: 'query',
  aggregate: TaskArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({
    app: AppTaskFields.name,
    kind: v.pipe(
      v.optional(AppTaskFields.kind),
      v.description('Только задачи этого вида; нет — всех видов'),
    ),
  }),
  output: v.array(v.object(TaskDetailFields)),
  errors: [],
  visible: true,
} as const;

export const ListAppTasksUcDef = UseCaseDef.define({
  ...LIST_APP_TASKS,
  calls: [ListPolisesUcDef, GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalListAppTasksUcDef = UseCaseDef.define(LIST_APP_TASKS);
