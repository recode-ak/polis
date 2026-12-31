import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ActivityArDef } from '../activity.ar';
import { ActivityErrors } from '../activity.errors';
import { EditActivityInput } from '../activity.state';

/** Право — приложение, которое завело: его проверяет сама операция. */
const EDIT_ACTIVITY = {
  name: 'editActivity',
  label: 'Править мероприятие',
  description:
    'Поправить название, описание или день открытого мероприятия. Зовёт приложение, которое его завело, и когда полис уже у другого или закрыт; прочим — ACCESS_DENIED; кто из людей вправе править, решает оно. Меняется только названное; null снимает описание и день, а название не снять. Прежние название, описание и день остаются в previous вместе с мигом правки и тем, кто правил: их видят все. Названо то же, что есть, или ничего — changed: false, и это не ошибка: повтор безвреден. Людей и отметок правка не трогает; задачи людям приложение ведёт само.',
  type: 'command',
  aggregate: ActivityArDef,
  callers: ['system'],
  visible: true,
  policy: allowAll,
  rules: [],
  input: EditActivityInput,
  output: v.object({
    changed: F.boolean('Записано ли что-то сейчас; false — всё как было'),
  }),
  errors: [ActivityErrors.NOT_FOUND, ActivityErrors.CLOSED],
  emits: [],
} as const;

export const EditActivityUcDef = UseCaseDef.define(EDIT_ACTIVITY);

/** Та же операция в договоре для других приложений. */
export const ExternalEditActivityUcDef = UseCaseDef.define(EDIT_ACTIVITY);
