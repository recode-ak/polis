import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectErrors } from '../../project/project.errors';
import { TaskArDef } from '../task.ar';
import { TaskFields, TaskState, TaskWordsFields } from '../task.state';

/** Для «Отчётности»: имена людей и полисов она ставит сама. */
export const ListDoneTasksUcDef = UseCaseDef.define({
  name: 'listDoneTasks',
  label: 'Выполненные поручения',
  description:
    'Поручения, которые люди закрыли выполненными за промежуток, со словами о сделанном: полиса — те, что закрыты в нём, цели — из всех полисов, где она стояла, или человека — где он исполнитель, во всех полисах. Отменённых, ставших целью и задач приложений нет.',
  type: 'query',
  aggregate: TaskArDef,
  callers: ['system'],
  policy: allowAll,
  input: v.pipe(
    actionInput({
      polisId: v.pipe(
        v.optional(TaskFields.polisId),
        v.description('Полис, где закрыли; нет — названы goalId или personId'),
      ),
      goalId: v.pipe(
        v.optional(TaskFields.goalId),
        v.description('Цель; нет — названы polisId или personId'),
      ),
      personId: v.pipe(
        v.optional(TaskFields.assigneeId),
        v.description(
          'Исполнитель; незнакомый — просто без поручений; нет — названы polisId или goalId',
        ),
      ),
      from: v.pipe(
        F.timestamp('начала промежутка'),
        v.description('С какого мига закрыты, включительно'),
      ),
      to: v.pipe(
        F.timestamp('конца промежутка'),
        v.description('До какого мига закрыты, не включая его'),
      ),
    }),
    v.check(
      ({ polisId, goalId, personId }) =>
        [polisId, goalId, personId].filter(Boolean).length === 1,
      'Нужно одно из трёх: polisId, goalId или personId',
    ),
  ),
  output: v.array(
    v.object({
      taskId: TaskState.entries.uuid,
      text: TaskFields.text,
      polisId: TaskFields.polisId,
      goal: v.pipe(
        v.optional(
          v.object({
            projectId: TaskFields.goalId,
            name: F.string('Имя цели сейчас'),
          }),
        ),
        v.description('Цель, в которой задача; нет — была в «Текущих»'),
      ),
      assigneeId: v.pipe(
        v.optional(TaskFields.assigneeId),
        v.description('Исполнитель; нет — закрыли, пока никто не взял'),
      ),
      closed: v.pipe(
        v.object({
          at: F.timestamp('закрытия'),
          by: F.uuid('того, кто закрыл'),
          ...TaskWordsFields,
        }),
        v.description('Кто и когда закрыл и что сказал о сделанном'),
      ),
    }),
  ),
  errors: [PolisErrors.NOT_FOUND, ProjectErrors.NOT_FOUND],
  calls: [GetPolisUcDef],
});
