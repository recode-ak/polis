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
import { TaskState } from '../task.state';

const TAKE_TASK = {
  name: 'takeTask',
  label: 'Взять задачу',
  description:
    'Человек из списка берёт задачу, которая ждёт, и становится её исполнителем. Берёт только тот, кого она называет, пока он член полиса или его участник: ни автор, ни организатор вне списка — нет, им — assignTask. Взял другой — TASK_TAKEN, и повтор своего взятия ответит им же, с собственным id. Отказался раньше — TASK_ALREADY_DECLINED. Передумал — declineTask: задача вернётся остальным из списка.',
  type: 'command',
  aggregate: TaskArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: TaskPolicy.rules.canTake,
  rules: [ProjectRules.rules.byPerson, ProjectRules.rules.sentByPolisOwner],
  input: actionInput({ taskId: TaskState.entries.uuid }),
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
  emits: [TaskEvents.taken],
} as const;

export const TakeTaskUcDef = UseCaseDef.define({
  ...TAKE_TASK,
  calls: [GetPolisUcDef, GetParticipantsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalTakeTaskUcDef = UseCaseDef.define(TAKE_TASK);
