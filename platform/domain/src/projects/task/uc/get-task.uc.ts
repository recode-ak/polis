import { actionInput, PersonVo, wordsVo } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '../../../polis/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { TaskArDef } from '../task.ar';
import { TaskErrors } from '../task.errors';
import { TaskFields, TaskState } from '../task.state';
import { TaskSummaryFields } from '../task-summary';

const AssigneeVo = v.object({
  person: v.pipe(PersonVo, v.description('Кто делает')),
  how: v.pipe(
    v.string(),
    v.description(
      'Как стал исполнителем: assigned — назначили, taken — взял сам; могут появиться новые',
    ),
  ),
  at: F.timestamp('когда стал исполнителем'),
  left: v.pipe(
    v.boolean(),
    v.description('Ушёл: больше не член полиса и не его участник'),
  ),
});

const ClosedVo = v.object({
  at: F.timestamp('закрытия'),
  by: v.pipe(
    v.optional(PersonVo),
    v.description('Кто закрыл; нет — закрыл не человек'),
  ),
  reason: v.pipe(
    v.optional(wordsVo(TaskFields.reason, 'Почему закрыли')),
    v.description('Почему отказались или отменили; нет — причины не называли'),
  ),
});

/** Открыто всем, и гостю: поручения не скрываются. */
const GET_TASK = {
  name: 'getTask',
  label: 'Задача',
  description:
    'Задача сейчас: что сделать, к какому дню, в чьих «Текущих», кто поставил, кто делает и чем кончилось. Исполнитель ушёл из полиса — left, и открытая задача без исполнителя — vacant: отметить выполненной или отменить её может организатор, отменить — и автор. Прошёл ли срок, решает клиент: день у каждого свой.',
  type: 'query',
  aggregate: TaskArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({ taskId: TaskState.entries.uuid }),
  output: v.object({
    ...TaskSummaryFields,
    assignee: v.pipe(
      v.optional(AssigneeVo),
      v.description('Исполнитель, и у закрытой; нет — не назначен'),
    ),
    vacant: v.pipe(
      v.boolean(),
      v.description('Открыта, а исполнителя нет или он ушёл'),
    ),
    closed: v.pipe(
      v.optional(ClosedVo),
      v.description('Когда, кто и почему закрыл; нет — открыта'),
    ),
  }),
  errors: [TaskErrors.NOT_FOUND, PolisErrors.NOT_FOUND],
  visible: true,
} as const;

export const GetTaskUcDef = UseCaseDef.define({
  ...GET_TASK,
  calls: [GetPolisUcDef, GetParticipantsUcDef, GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalGetTaskUcDef = UseCaseDef.define(GET_TASK);
