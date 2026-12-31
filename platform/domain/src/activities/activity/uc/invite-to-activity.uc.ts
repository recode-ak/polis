import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ActivityArDef } from '../activity.ar';
import { ActivityErrors } from '../activity.errors';
import { ActivityFields, PeopleInput } from '../activity.state';

/** Право — приложение, которое завело: его проверяет сама операция. */
const INVITE_TO_ACTIVITY = {
  name: 'inviteToActivity',
  label: 'Позвать на мероприятие',
  description:
    'Дозвать людей на открытое мероприятие. Зовёт приложение, которое его завело, и когда полис уже у другого или закрыт; прочим — ACCESS_DENIED. Добавятся только те, кого в списке нет: их и вернёт invited; у прочих ни роль, ни отметки не меняются, поэтому повтор безопасен. Пришедший сам званым не станет. Позванным polis не пишет и задач не открывает. Больше 500 человек в списке — ACTIVITY_TOO_MANY, и не добавлен никто.',
  type: 'command',
  aggregate: ActivityArDef,
  callers: ['system'],
  visible: true,
  policy: allowAll,
  rules: [],
  input: actionInput({
    activityId: ActivityFields.activityId,
    people: PeopleInput,
  }),
  output: v.object({
    invited: v.pipe(
      F.sensitive(v.array(F.uuid('человека'))),
      v.description('Кого добавил этот вызов; пусто — все уже были в списке'),
    ),
  }),
  errors: [
    ActivityErrors.NOT_FOUND,
    ActivityErrors.CLOSED,
    ActivityErrors.TOO_MANY,
  ],
  emits: [],
} as const;

export const InviteToActivityUcDef = UseCaseDef.define(INVITE_TO_ACTIVITY);

/** Та же операция в договоре для других приложений. */
export const ExternalInviteToActivityUcDef =
  UseCaseDef.define(INVITE_TO_ACTIVITY);
