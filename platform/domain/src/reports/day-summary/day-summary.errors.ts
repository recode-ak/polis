import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';

export const DaySummaryErrors = ErrorDef.define('DAY_SUMMARY', {
  NOT_FOUND: {
    kind: 'not_found',
    label: 'Итога нет',
    description:
      'Итога дня с таким id нет: собранный не удаляют, а id даёт listDaySummaries или весть «Итог дня готов».',
    payload: v.object({ summaryId: F.uuid('итога') }),
  },
});
