import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';

export const HistoryErrors = ErrorDef.define('HISTORY', {
  NOT_FOUND: {
    kind: 'not_found',
    label: 'Истории нет',
    description: 'Ни полиса, ни проекта, ни задачи с таким id нет.',
    payload: v.object({ objectId: F.uuid('объекта') }),
  },
});
