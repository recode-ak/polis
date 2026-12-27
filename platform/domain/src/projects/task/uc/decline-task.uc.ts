import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '../../../polis/contract';
import { ProjectRules } from '../../project/project.rules';
import { TaskArDef } from '../task.ar';
import { TaskErrors } from '../task.errors';
import { TaskEvents } from '../task.events';
import { TaskPolicy } from '../task.policy';
import { TaskInputFields, TaskState } from '../task.state';

const DECLINE_TASK = {
  name: 'declineTask',
  label: 'Отказаться от задачи',
  description:
    'Исполнитель отказывается и говорит почему: задача закрыта, другому сама не переходит — нужна всё ещё, поставь новую. Отказывается он, пока он член полиса или его участник; больше никто — организатор отменяет, cancelTask. Повтор ответит TASK_CLOSED. Причина видна всем и остаётся в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: TaskArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: TaskPolicy.rules.canDecline,
  rules: [ProjectRules.rules.sentByPolisOwner],
  input: actionInput({
    taskId: TaskState.entries.uuid,
    reason: TaskInputFields.reason,
  }),
  output: v.object({}),
  errors: [
    TaskErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    TaskErrors.CLOSED,
  ],
  emits: [TaskEvents.declined],
} as const;

export const DeclineTaskUcDef = UseCaseDef.define({
  ...DECLINE_TASK,
  calls: [GetPolisUcDef, GetParticipantsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalDeclineTaskUcDef = UseCaseDef.define(DECLINE_TASK);
