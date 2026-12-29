import { ErrorDef } from 'dmg-core';
import * as v from 'valibot';
import { FoundTrapVo, TrapFields } from './trap.state';

export const TrapErrors = ErrorDef.define('TRAP', {
  NOT_FOUND: {
    kind: 'not_found',
    label: 'Ловушки нет',
    description: 'Ловушки с таким номером нет.',
    payload: v.object({ no: TrapFields.no }),
  },
  SIMILAR: {
    kind: 'conflict',
    label: 'Похожая уже есть',
    description:
      'Похожие ловушки уже записаны, similar — до трёх, ближайшая первой. Ничего не записано. Та же — дополни её через editTrap; другая — повтори с another: true.',
    payload: v.object({
      similar: v.pipe(
        v.array(FoundTrapVo),
        v.description('Похожие, ближайшая первой'),
      ),
    }),
  },
  TOO_MANY_SYMPTOMS: {
    kind: 'conflict',
    label: 'Симптомов слишком много',
    description:
      'Вместе с прежними симптомов стало бы больше десяти. Ничего не изменено: для поиска хватит и этих.',
  },
});
