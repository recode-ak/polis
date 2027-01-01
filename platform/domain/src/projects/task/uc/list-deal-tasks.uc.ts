import { actionInput, HappenedField } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { TaskArDef } from '../task.ar';
import { TaskFields, TaskState, TaskStateText } from '../task.state';

/** Для «Отчётности»: что сделано и что осталось у дел, одним вызовом на все. */
export const ListDealTasksUcDef = UseCaseDef.define({
  name: 'listDealTasks',
  label: 'Задачи дел',
  description:
    'Задачи многих дел сразу, открытые и закрытые, и задачи приложений: целей, goalIds, — из всех полисов, где цель стояла, и «Текущих» полисов, polisIds, — только без цели. Каждая — один раз; незнакомых целей и полисов в ответе просто нет.',
  type: 'query',
  aggregate: TaskArDef,
  callers: ['system'],
  policy: allowAll,
  input: v.pipe(
    actionInput({
      goalIds: v.pipe(
        v.optional(v.array(TaskFields.goalId)),
        v.description('Чьи задачи: эти цели; нет — целей не называют'),
      ),
      polisIds: v.pipe(
        v.optional(v.array(TaskFields.polisId)),
        v.description(
          'Чьи «Текущие»: эти полисы, без задач их целей; нет — полисов не называют',
        ),
      ),
    }),
    v.check(
      ({ goalIds, polisIds }) =>
        goalIds !== undefined || polisIds !== undefined,
      'Нужно goalIds, polisIds или оба',
    ),
  ),
  output: v.array(
    v.object({
      taskId: TaskState.entries.uuid,
      text: TaskFields.text,
      polisId: v.pipe(
        TaskFields.polisId,
        v.description('Где стоит, а закрытая — где закрыли'),
      ),
      goalId: v.pipe(
        v.optional(TaskFields.goalId),
        v.description('Цель, в которой задача; нет — в «Текущих»'),
      ),
      state: TaskStateText,
      agent: v.pipe(
        v.optional(v.literal(true)),
        v.description(
          'Поручение, где людей нет: ведёт агент, есть и у закрытого; нет — не агент',
        ),
      ),
      assigneeId: v.pipe(
        v.optional(TaskFields.assigneeId),
        v.description(
          'Исполнитель, есть и у закрытой; нет — никто не взял, ведёт агент или приложение',
        ),
      ),
      since: v.pipe(
        v.object({ at: F.timestamp('заведения'), happened: HappenedField }),
        v.description('Когда задачу завели'),
      ),
      closed: v.pipe(
        v.optional(
          v.object({
            at: F.timestamp('закрытия'),
            by: v.pipe(
              v.optional(F.uuid('того, кто закрыл')),
              v.description('Кто закрыл; нет — закрыло приложение'),
            ),
            happened: HappenedField,
          }),
        ),
        v.description('Когда и кто закрыл, чем бы ни кончилась; нет — открыта'),
      ),
    }),
  ),
  errors: [],
});
