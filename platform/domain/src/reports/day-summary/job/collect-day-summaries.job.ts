import { JobDef } from 'dmg-core';
import { ListDoneWorkUcDef } from '../../../labor/contract';
import { ListPolisesUcDef } from '../../../polis/contract';
import { ListDealsUcDef, ListDoneTasksUcDef } from '../../../projects/contract';
import { CompanyDayArDef } from '../../company-day/company-day.ar';
import { CompanyDayNoticeEvents } from '../../company-day/company-day-notice.events';
import { ReportArDef } from '../../report/report.ar';
import { ReportingMarkArDef } from '../../reporting-mark/reporting-mark.ar';
import { DaySummaryArDef } from '../day-summary.ar';

export const COLLECT_DAY_SUMMARIES_INTERVAL_MS = 3_600_000;

export const CollectDaySummariesJobDef = JobDef.define({
  name: 'collectDaySummaries',
  label: 'Собрать итоги дня',
  description:
    'Раз в час, ровно в час, и через несколько минут после запуска. У каких компаний настал их час — собирает итоги снизу вверх: цели, проекты, подразделения, сама компания; вложенная компания собирает свои. Запись одна — итогом идёт она, рассказало приложение — его слова, помечено для отчётности — только они, а нет их — «Данных нет»; иначе просит модель пересказать. Модель молчит или ответила не так — ждут это место и всё над ним, спросит через час, а через три часа вместо пересказа встанет перечень записей. Записанный итог заново не собирает. После простоя догоняет три последних дня. Собрано всё за промежуток — приложению-хозяину компании уходит весть.',
  schedule: {
    ...{ kind: 'interval', intervalMs: COLLECT_DAY_SUMMARIES_INTERVAL_MS },
    ...{ alignUtc: true, runAtStart: true },
  },
  scans: [DaySummaryArDef, CompanyDayArDef, ReportArDef, ReportingMarkArDef],
  calls: [
    ListPolisesUcDef,
    ListDealsUcDef,
    ListDoneTasksUcDef,
    ListDoneWorkUcDef,
  ],
  emits: [CompanyDayNoticeEvents.summaryReady],
});
