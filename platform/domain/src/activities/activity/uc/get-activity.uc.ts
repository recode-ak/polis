import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ActivityArDef } from '../activity.ar';
import { ActivityErrors } from '../activity.errors';
import { ActivityFields, PersonView } from '../activity.state';

/** Открыто всем, и гостю: ответ от читателя не зависит. */
const GET_ACTIVITY = {
  name: 'getActivity',
  label: 'Мероприятие целиком',
  description:
    'Одно мероприятие: у какого дела, что и до какого дня, кого звали, где каждый сейчас и все его отметки с ответами, временем и тем, кто их поставил; кончилось — чем и когда. Отвечает всем одинаково, и гостю, и после конца, и когда дело или полис закрыты. Имён людей нет, только id.',
  type: 'query',
  aggregate: ActivityArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: actionInput({ activityId: ActivityFields.activityId }),
  output: v.object({
    activityId: ActivityFields.activityId,
    app: ActivityFields.app,
    about: ActivityFields.about,
    polisId: ActivityFields.polisId,
    kind: ActivityFields.kind,
    title: ActivityFields.title,
    text: ActivityFields.text,
    link: ActivityFields.link,
    dueAt: ActivityFields.dueAt,
    refs: ActivityFields.refs,
    openedAt: ActivityFields.openedAt,
    openedBy: ActivityFields.openedBy,
    people: v.pipe(
      F.sensitive(v.array(PersonView)),
      v.description('Кого звали и кто пришёл сам, по порядку появления'),
    ),
    closed: ActivityFields.closed,
  }),
  errors: [ActivityErrors.NOT_FOUND],
} as const;

export const GetActivityUcDef = UseCaseDef.define(GET_ACTIVITY);

/** Та же операция в договоре для других приложений. */
export const ExternalGetActivityUcDef = UseCaseDef.define(GET_ACTIVITY);
