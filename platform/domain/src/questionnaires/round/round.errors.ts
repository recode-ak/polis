import { ErrorDef } from 'dmg-core';
import * as v from 'valibot';
import { RoundFields } from './round.state';

export const RoundErrors = ErrorDef.define('ROUND', {
  NOT_FOUND: {
    kind: 'not_found',
    label: 'Круга нет',
    description: 'Круга с таким идентификатором нет.',
    payload: v.object({ roundId: RoundFields.roundId }),
  },
  ID_TAKEN: {
    kind: 'conflict',
    label: 'Id занят другим кругом',
    description:
      'Под этим roundId уже идёт другой круг: другого приложения, полиса, вида или ключа повода, — либо askedId спрошенного стоит в другом круге; его id — roundId. Ничего не записано. Выводи id из повода, а askedId — из круга и роли.',
    payload: v.object({ roundId: RoundFields.roundId }),
  },
  CLOSED: {
    kind: 'conflict',
    label: 'Круг закрыт',
    description:
      'Ответы больше не принимают; чем он кончился, говорит by: all — закончили все, expired — вышел срок, app — закрыло приложение. Ничего не записано.',
    payload: v.object({
      by: RoundFields.closedBy,
      closedAt: RoundFields.closedAt,
    }),
  },
});
