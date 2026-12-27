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
import { TaskErrors } from '../task.errors';
import { TaskState } from '../task.state';
import { TaskDetailFields } from '../task-summary';

/** Открыто всем, и гостю: поручения не скрываются. */
const GET_TASK = {
  name: 'getTask',
  label: 'Задача',
  description:
    'Задача сейчас: что сделать, к какому дню, в каком полисе и в какой его цели, кто поставил, кто делает и чем кончилось. Исполнитель ушёл из полиса — left, и открытая задача без исполнителя — vacant: отметить выполненной или отменить её может организатор, отменить — и автор. Прошёл ли срок, решает клиент: день у каждого свой.',
  type: 'query',
  aggregate: TaskArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({ taskId: TaskState.entries.uuid }),
  output: v.object(TaskDetailFields),
  errors: [TaskErrors.NOT_FOUND, PolisErrors.NOT_FOUND],
  visible: true,
} as const;

export const GetTaskUcDef = UseCaseDef.define({
  ...GET_TASK,
  calls: [GetPolisUcDef, GetParticipantsUcDef, GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalGetTaskUcDef = UseCaseDef.define(GET_TASK);
