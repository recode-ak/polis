import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  ListPolisesUcDef,
} from '../../../polis/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { TaskArDef } from '../task.ar';
import { TaskDetailFields } from '../task-summary';

/** Открыто всем, и гостю: поручения не скрываются. */
const LIST_AUTHORED_TASKS = {
  name: 'listAuthoredTasks',
  label: 'Что человек поручил',
  description:
    'Поручения, которые поставил человек, по всем полисам, и закрытые, давние первыми: кто делает или из кого ждут, а у закрытой, closed, — кто, когда и почему закрыл. Чем кончилась, говорит state. Исполнитель открытой ушёл — left; открыта, а делать некому — vacant. Предела у списка нет: он растёт с каждым поручением. Задач агента, где людей нет, здесь нет: их человек никому не поручал. Задач приложений здесь нет: автора у них нет, их даёт listAppTasks. Ничего не поручал или человек незнаком — пустой список. Прошёл ли срок, решает клиент: день у каждого свой.',
  type: 'query',
  aggregate: TaskArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({ personId: F.uuid('человека, который поручил') }),
  output: v.array(v.object(TaskDetailFields)),
  errors: [],
  visible: true,
} as const;

export const ListAuthoredTasksUcDef = UseCaseDef.define({
  ...LIST_AUTHORED_TASKS,
  calls: [
    ListPolisesUcDef,
    GetPolisUcDef,
    GetParticipantsUcDef,
    GetUsersByIdsUcDef,
  ],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalListAuthoredTasksUcDef =
  UseCaseDef.define(LIST_AUTHORED_TASKS);
