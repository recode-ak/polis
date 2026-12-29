import { EventDef, F } from 'dmg-core';
import * as v from 'valibot';
import { EndingWeekField } from '../week-summary/ending-week';

/**
 * Весть другим приложениям: только id, слова читатель берёт сам. В «Историю»
 * она не идёт (D-PL-38).
 */
export const CompanyDayNoticeEvents = EventDef.define('reports.companyDay', {
  summaryReady: {
    label: 'Итог дня готов',
    description:
      'У компании собраны все итоги за промежуток, и её собственный среди них; слова — в listDaySummaries. Слышит приложение-хозяин компании, одно за всё внутри; хозяина нет — нет и вести. За день, когда ничего не сделано, и за тот, где у компании «Данных нет», её тоже нет. Повтор узнают по summaryId: за один day итогов бывает два, если сменили час.',
    exposed: true,
    payload: v.object({
      app: F.string('Приложение, которому весть'),
      polisId: F.uuid('компании'),
      summaryId: F.uuid('итога компании'),
      day: F.day('За какой день итог, ГГГГ-ММ-ДД'),
      from: F.timestamp('начала промежутка, включительно'),
      to: F.timestamp('конца промежутка, не включая его'),
      week: EndingWeekField,
    }),
  },
});
