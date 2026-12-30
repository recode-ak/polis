import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '../../../polis/contract';
import { ProjectErrors } from '../../project/project.errors';
import { ProjectRules } from '../../project/project.rules';
import { TaskArDef } from '../task.ar';
import { TaskErrors } from '../task.errors';
import { TaskEvents } from '../task.events';
import { TaskPolicy } from '../task.policy';
import { TaskInputFields, TaskState } from '../task.state';
import { TaskNoticeEvents } from '../task-notice.events';

const DECLINE_TASK = {
  name: 'declineTask',
  label: 'Отказаться от задачи',
  description:
    'Исполнитель или человек из списка отказывается и говорит почему. Остался в списке кто-то ещё — задача ждёт его, и когда отказался уже взявший; никого — она закрыта, declined, и нужна всё ещё — поставь новую. Сам он вернуться к ней не может. Отказывается он, пока он член полиса или его участник; больше никто — организатор отменяет, cancelTask, или поручает другим, assignTask. Повтор ответит TASK_ALREADY_DECLINED, а у закрытой — TASK_CLOSED; задачу взял другой — TASK_TAKEN: отказываться уже не нужно. Причина видна всем и остаётся в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: TaskArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: TaskPolicy.rules.canDecline,
  rules: [ProjectRules.rules.byPerson, ProjectRules.rules.sentByPolisOwner],
  input: actionInput({
    taskId: TaskState.entries.uuid,
    reason: TaskInputFields.reason,
  }),
  output: v.object({}),
  errors: [
    TaskErrors.NOT_FOUND,
    TaskErrors.OF_APP,
    PolisErrors.NOT_FOUND,
    ProjectErrors.BY_PERSON_ONLY,
    PolisErrors.OWNER_APP_OTHER,
    TaskErrors.CLOSED,
    TaskErrors.ALREADY_DECLINED,
    TaskErrors.TAKEN,
  ],
  emits: [
    TaskEvents.declined,
    TaskNoticeEvents.settled,
    TaskNoticeEvents.refused,
  ],
} as const;

export const DeclineTaskUcDef = UseCaseDef.define({
  ...DECLINE_TASK,
  calls: [GetPolisUcDef, GetParticipantsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalDeclineTaskUcDef = UseCaseDef.define(DECLINE_TASK);
