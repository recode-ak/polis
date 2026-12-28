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
    v.optional(
      v.strictObject({
        ...SummaryTimeFields,
        by: F.uuid('организатора, который назвал час'),
        at: F.timestamp('когда назвал'),
      }),
    ),
    v.description(
      'Час и пояс, названные последними, прежних не храним; нет — не называли',
    ),
  ),
  upTo: v.pipe(
    v.optional(F.timestamp('докуда собрано')),
    v.description('Докуда собраны итоги; нет — сборка ни разу не шла'),
  ),
  started: v.pipe(
    v.optional(
      v.strictObject({
        to: F.timestamp('конца промежутка'),
        ...SummaryTimeFields,
        at: F.timestamp('когда сборку начали'),
      }),
    ),
    v.description(
      'Промежуток от upTo, который собирают, с часом и поясом на миг начала: смена часа его не касается; нет — ничего не собирают',
    ),
  ),
});

export type CompanyDayState = v.InferOutput<typeof CompanyDayState>;
