import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '../../../polis/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { TaskArDef } from '../task.ar';
import { TaskFields } from '../task.state';
import { TaskDetailFields } from '../task-summary';

/** Открыто всем, и гостю: поручения не скрываются. */
const LIST_TASKS = {
  name: 'listTasks',
  label: 'Задачи полиса',
  description:
    'Все задачи полиса, и закрытые, давно ждущие первыми: и в «Текущих», и в целях — у этих есть goal. Назвали цель, goalId, — только её задачи; незнакомая цель и цель другого полиса — пустой список. Закрытые задачи остаются за полисом, где их закрыли: цель передали или дали ей свой полис — ищут их по прежнему полису. Ждущая, waiting, — со списком people. Кто ушёл, у открытой, — left; открыта, а делать некому — vacant. Открытая приложением, open, — с app: чья она, какого вида и с каким ключом. Без closed — открыта: такие и мешают закрыть полис, задачи открытой цели — вместе с ней. Прошёл ли срок, решает клиент: день у каждого свой.',
  type: 'query',
  aggregate: TaskArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({
    polisId: TaskFields.polisId,
    goalId: v.pipe(
      v.optional(TaskFields.goalId),
      v.description('Только задачи этой цели; нет — все задачи полиса'),
    ),
  }),
  output: v.array(v.object(TaskDetailFields)),
  errors: [PolisErrors.NOT_FOUND],
  visible: true,
} as const;

export const ListTasksUcDef = UseCaseDef.define({
  ...LIST_TASKS,
  calls: [GetPolisUcDef, GetParticipantsUcDef, GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalListTasksUcDef = UseCaseDef.define(LIST_TASKS);
