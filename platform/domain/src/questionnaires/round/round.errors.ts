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
  STILL_OPEN: {
    kind: 'conflict',
    label: 'Круг ещё идёт',
    description:
      'Своё слово говорят, когда круг закрыт: до того не видно, что сказали. Ничего не записано.',
  },
  NOTHING_ABOUT_YOU: {
    kind: 'conflict',
    label: 'О тебе здесь не говорили',
    description:
      'Никто другой в этом круге о человеке не сказал: своё слово рядом поставить не с чем. Ничего не записано.',
  },
  NO_OWN_WORD: {
    kind: 'not_found',
    label: 'Своего слова нет',
    description: 'Человек в этом круге своего слова не говорил.',
  },
});
