import { TimeZoneField } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import { ReportEntryVo } from './report-entry';

/** За какие дни читают отчётность: одно и то же у всех её чтений. */
export const DaysFields = {
  from: v.pipe(
    F.day('С какого дня'),
    v.description('С какого дня, ГГГГ-ММ-ДД, включительно'),
  ),
  to: v.pipe(
    F.day('По какой день'),
    v.description('По какой день, ГГГГ-ММ-ДД, включительно'),
  ),
  timeZone: v.pipe(
    TimeZoneField,
    v.description(
      'Часовой пояс, Asia/Oral: по нему закрытие задачи и конец работы относят к дню; на день отчёта не влияет',
    ),
  ),
};

type Days = { readonly from: string; readonly to: string };

/** Дни названы вперёд; один и тот же день — тоже промежуток. */
export const daysInOrder = <T extends Days>() =>
  v.check<T, string>(
    ({ from, to }) => from <= to,
    'Конец, to, раньше начала, from',
  );

export const EntriesVo = v.object({
  entries: v.pipe(
    v.array(ReportEntryVo),
    v.description('Записи по порядку: день, затем at'),
  ),
});
