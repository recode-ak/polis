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
    'Задача сейчас: что сделать, к какому дню, в каком полисе и в какой его цели, кто поставил, кто делает, кому предложили и чем кончилось. Ждёт, кто возьмёт, — waiting, исполнителя нет, а people говорит, из кого ждут и кто уже отказался. Открыта, а человек ушёл из полиса — left, у закрытой он всегда false; открыта, а делать некому — vacant: отметить выполненной может организатор, отменить или поручить другим — и автор. Людей нет, ведёт её агент по поручению автора, — agent, а vacant false. Открыло приложение — open и app: автора нет, список people — от него, left и vacant всегда false, закрывает её оно само. Прошёл ли срок, решает клиент: день у каждого свой.',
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
