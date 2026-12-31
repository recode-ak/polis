import { actionInput } from '@polis/kernel';
import { F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ActivityArDef } from '../activity.ar';
import { ActivityErrors } from '../activity.errors';
import { ActivityPolicy } from '../activity.policy';
import { ActivityFields } from '../activity.state';

const SAY_ABSENT = {
  name: 'sayAbsent',
  label: 'Сказать «меня не было»',
  description:
    'Человек говорит о себе, что его не было, хотя «сделал» за него отметил другой: в countActivities это мероприятие у него не идёт, и приглашение тоже. Зовёт он сам, из приложения, которое завело мероприятие; из другого, и если приложение зовёт без человека, — ACCESS_DENIED. Можно, если последнее «сделал» поставил не он, где бы он ни был сейчас: и когда просят снова, и когда отказался. Он становится absent, прежние отметки остаются и видны. Можно и после конца, каким бы он ни был: исход не меняется, решает приложение. Передумал — markActivity с done от его же имени, пока открыто; чужие отметки absent не меняют. После конца «меня не было» обратно не снять: предупреди человека. Уже сказал — changed: false, и это не ошибка.',
  type: 'command',
  aggregate: ActivityArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ActivityPolicy.rules.isSelf,
  rules: [],
  input: actionInput({ activityId: ActivityFields.activityId }),
  output: v.object({
    changed: F.boolean('Записано ли что-то сейчас; false — уже сказал'),
  }),
  errors: [ActivityErrors.NOT_FOUND, ActivityErrors.NOT_MARKED],
  emits: [],
} as const;

export const SayAbsentUcDef = UseCaseDef.define(SAY_ABSENT);

/** Та же операция в договоре для других приложений. */
export const ExternalSayAbsentUcDef = UseCaseDef.define(SAY_ABSENT);
