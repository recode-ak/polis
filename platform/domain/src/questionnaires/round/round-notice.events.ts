import { EventDef } from 'dmg-core';
import * as v from 'valibot';
import { RoundFields } from './round.state';

/**
 * Весть приложению круга: только id, ответы оно берёт само. В «Историю» она не
 * идёт (D-PL-44).
 */
export const RoundNoticeEvents = EventDef.define('questionnaires.round', {
  closed: {
    label: 'Круг закрыт',
    description:
      'Круг кончился, ответы открыты: они в getRound. Слышит приложение, которое его открыло. Весть о круге одна; доставка — не меньше одного раза, повтор узнают по roundId. Задачи круга закрываются следом и могут отстать от вести.',
    exposed: true,
    payload: v.object({
      app: RoundFields.app,
      roundId: RoundFields.roundId,
      polisId: RoundFields.polisId,
    }),
  },
});
