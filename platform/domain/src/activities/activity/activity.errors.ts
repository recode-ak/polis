import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';
import { ActivityFields } from './activity.state';

export const ActivityErrors = ErrorDef.define('ACTIVITY', {
  NOT_FOUND: {
    kind: 'not_found',
    label: 'Мероприятия нет',
    description: 'Мероприятия с таким идентификатором нет.',
    payload: v.object({ activityId: ActivityFields.activityId }),
  },
  ID_TAKEN: {
    kind: 'conflict',
    label: 'Id занят другим мероприятием',
    description:
      'Под этим activityId уже есть другое мероприятие: другого приложения, дела или вида. Ничего не записано. Выводи id из повода.',
  },
  CLOSED: {
    kind: 'conflict',
    label: 'Мероприятие кончилось',
    description:
      'Людей, отметок и правок больше не принимают; чем кончилось — outcome, когда — at. Ничего не записано. Кончили по ошибке — заведи новое с новым id.',
    payload: v.object({
      outcome: ActivityFields.outcome,
      at: F.timestamp('конца'),
    }),
  },
  ROLE_NEEDED: {
    kind: 'conflict',
    label: 'Нужна роль',
    description:
      'Человека в списке нет, а в какой он роли, не сказано: назови as. Ничего не записано.',
    payload: v.object({ personId: ActivityFields.personId }),
  },
  TOO_MANY: {
    kind: 'conflict',
    label: 'Слишком много людей',
    description:
      'В списке стало бы больше 500 человек. Ничего не записано, и никто из названных не добавлен.',
  },
  NOT_MARKED: {
    kind: 'conflict',
    label: 'Тебя здесь никто не отмечал',
    description:
      '«Меня не было» говорят, когда «сделал» за тебя отметил другой. Здесь такой отметки нет или последнюю ты поставил сам. Ничего не записано.',
  },
});
