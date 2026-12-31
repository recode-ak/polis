import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import { ActivityArDef } from '../activity.ar';
import { ActivityErrors } from '../activity.errors';
import { ActivityFields, ActivityView } from '../activity.state';

/** Открыто всем, и гостю: ответ от читателя не зависит. */
const GET_ACTIVITY = {
  name: 'getActivity',
  label: 'Мероприятие целиком',
  description:
    'Одно мероприятие: у какого дела, что и до какого дня, кого звали, где каждый сейчас и все его отметки с ответами, временем и тем, кто их поставил; правили название, описание или день — прежние в previous; кончилось — чем и когда. Отвечает всем одинаково, и гостю, и после конца, и когда дело или полис закрыты. Имён людей нет, только id.',
  type: 'query',
  aggregate: ActivityArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: actionInput({ activityId: ActivityFields.activityId }),
  output: ActivityView,
  errors: [ActivityErrors.NOT_FOUND],
} as const;

export const GetActivityUcDef = UseCaseDef.define(GET_ACTIVITY);

/** Та же операция в договоре для других приложений. */
export const ExternalGetActivityUcDef = UseCaseDef.define(GET_ACTIVITY);
