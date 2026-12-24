import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';

export const WorkErrors = ErrorDef.define('WORK', {
  NOT_FOUND: {
    kind: 'not_found',
    label: 'Записи нет',
    description: 'Записи работы с таким номером нет.',
    payload: v.object({ workId: F.uuid('записи') }),
  },
});
