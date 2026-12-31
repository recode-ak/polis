import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ActivityArDef } from '../activity.ar';
import { ActivityErrors } from '../activity.errors';
import { CloseActivityInput } from '../activity.state';

/** Право — приложение, которое завело: его проверяет сама операция. */
const CLOSE_ACTIVITY = {
  name: 'closeActivity',
  label: 'Закончить мероприятие',
  description:
    'Закончить мероприятие: завершено, не состоялось или отменено. Зовёт приложение, которое его завело, и когда полис уже у другого или закрыт; прочим — ACCESS_DENIED. Сам polis не заканчивает ничего, и в день dueAt тоже. После конца людей и отметок не принимают, кроме «меня не было» (sayAbsent), открыть снова нельзя; записанное остаётся и читается. Уже кончилось — closed: false, прежний исход остаётся. Задачи людей закрывает приложение. Причину увидят все: чужих тайн в ней не писать.',
  type: 'command',
  aggregate: ActivityArDef,
  callers: ['system'],
  visible: true,
  policy: allowAll,
  rules: [],
  input: CloseActivityInput,
  output: v.object({
    closed: F.boolean('Закончено сейчас; false — кончилось раньше'),
  }),
  errors: [ActivityErrors.NOT_FOUND],
  emits: [],
} as const;

export const CloseActivityUcDef = UseCaseDef.define(CLOSE_ACTIVITY);

/** Та же операция в договоре для других приложений. */
export const ExternalCloseActivityUcDef = UseCaseDef.define(CLOSE_ACTIVITY);
