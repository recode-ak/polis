import { type Author, authorFields } from '@polis/kernel';
import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

/** Метка — для хранения, операций и ответов. Работают обе одинаково. */
export const ReportingMarkField = v.pipe(
  v.picklist(['auto', 'sensitive'], 'Нужна метка auto или sensitive'),
  v.description(
    'auto — итог составляет само приложение; sensitive — сырое в polis не кладут, только очищенное. Работают одинаково',
  ),
);
export type ReportingMark = v.InferOutput<typeof ReportingMarkField>;

/** Схема строгая: незнакомое поле останавливает чтение, а не стирается. */
export const ReportingMarkState = v.pipe(
  v.strictObject({
    ...BaseEntityFields,
    mark: v.pipe(
      v.optional(ReportingMarkField),
      v.description('Нынешняя метка; нет — сняли'),
    ),
    by: v.pipe(
      v.optional(F.uuid('организатора, который поставил или снял')),
      v.description('Кто поставил или снял; нет — приложение, app'),
    ),
    app: v.pipe(
      v.optional(F.string('Имя приложения')),
      v.description('Какое приложение поставило или сняло; нет — человек, by'),
    ),
    at: F.timestamp('когда поставили или сняли'),
  }),
  v.check(
    ({ by, app }) => (by === undefined) !== (app === undefined),
    'Метку ставит либо человек, либо приложение',
  ),
);
export type ReportingMarkState = v.InferOutput<typeof ReportingMarkState>;

/** Слово, поставленное последним: метка или «снята», кто и когда. */
export const markSaid = (
  mark: ReportingMark | undefined,
  by: Author,
  at: number,
) => ({ mark, by: undefined, app: undefined, ...authorFields(by), at });
