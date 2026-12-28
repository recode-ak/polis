import { TimeZoneField } from '@polis/kernel';
import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

/** Час итога дня — для хранения, операций и ответов. */
export const SummaryTimeFields = {
  hour: v.pipe(
    F.int('Час, когда собирают итог дня, 0–23'),
    v.minValue(0, 'Нужен час от 0 до 23'),
    v.maxValue(23, 'Нужен час от 0 до 23'),
  ),
  timeZone: v.pipe(
    TimeZoneField,
    v.description('Часовой пояс этого часа, имя из базы IANA: Asia/Oral'),
  ),
};

/** Схема строгая: незнакомое поле останавливает чтение, а не стирается. */
export const CompanyDayState = v.strictObject({
  ...BaseEntityFields,
  named: v.pipe(
    v.strictObject({
      ...SummaryTimeFields,
      by: F.uuid('организатора, который назвал час'),
      at: F.timestamp('когда назвал'),
    }),
    v.description('Час и пояс, названные последними; прежних не храним'),
  ),
});

export type CompanyDayState = v.InferOutput<typeof CompanyDayState>;
