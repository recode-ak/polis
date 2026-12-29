import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ListDoneWorkUcDef } from '../../../labor/contract';
import { ListPolisesUcDef, PolisErrors } from '../../../polis/contract';
import {
  ListDealsUcDef,
  ListDoneTasksUcDef,
  ProjectErrors,
} from '../../../projects/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { ReportEntryVo } from '../../report/report-entry';
import { DaySummaryArDef } from '../day-summary.ar';
import { DaySummaryErrors } from '../day-summary.errors';

/** Открыто всем, и гостю, как и сами записи. */
const LIST_SUMMARY_ENTRIES = {
  name: 'listSummaryEntries',
  label: 'Записи итога',
  description:
    'Из чего собран итог дня: записи, что в него вошли, и те, что нет, — в том же виде, что в listReports, от ранних к поздним; день — в поясе итога. Слова — нынешние: отчёт исправили после сборки — здесь новый текст, а итог прежний. Стёртых отчётов и скрытой работы нет, поэтому вошедших бывает меньше, чем было.',
  type: 'query',
  aggregate: DaySummaryArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: actionInput({ summaryId: F.uuid('итога') }),
  output: v.object({
    entered: v.pipe(
      v.array(ReportEntryVo),
      v.description(
        'Вошли в итог, и через итоги под ним; дело передали другому — запись всё равно здесь',
      ),
    ),
    missed: v.pipe(
      v.array(ReportEntryVo),
      v.description(
        'Не вошли: того же промежутка, сейчас стоят здесь или внутри, но опоздали, пришли с переданной целью, не поместились или уступили рассказу приложения',
      ),
    ),
  }),
  errors: [
    DaySummaryErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.NOT_FOUND,
  ],
} as const;

export const ListSummaryEntriesUcDef = UseCaseDef.define({
  ...LIST_SUMMARY_ENTRIES,
  calls: [
    ListPolisesUcDef,
    ListDealsUcDef,
    ListDoneTasksUcDef,
    ListDoneWorkUcDef,
    GetUsersByIdsUcDef,
  ],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalListSummaryEntriesUcDef =
  UseCaseDef.define(LIST_SUMMARY_ENTRIES);
