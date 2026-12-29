import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ReportArDef } from '../report.ar';
import { ReportErrors } from '../report.errors';
import { ReportPolicy } from '../report.policy';
import { ReportState } from '../report.state';

const ERASE_REPORT = {
  name: 'eraseReport',
  label: 'Стереть отчёт',
  description:
    'Стирает слова отчёта, за день или за неделю, строки о людях и все прежние редакции. Остаётся след: дни, место, чей труд, кто записал и когда стёр. Может только тот, кто записал: человек — и после выхода из полиса, приложение — само, без человека, и после смены хозяина; закрытый полис и чужой хозяин не мешают. Уже стёрт — успех, ничего не меняется. Вернуть слова нельзя, и повтор записи их не вернёт. В снимках данных они живут, пока снимки не сменятся.',
  type: 'command',
  aggregate: ReportArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ReportPolicy.rules.canAmend,
  input: actionInput({ reportId: ReportState.entries.uuid }),
  output: v.object({}),
  errors: [ReportErrors.NOT_FOUND],
  emits: [],
} as const;

/** День стирания — часы. */
export const EraseReportUcDef = UseCaseDef.define(ERASE_REPORT);

/** Та же операция в договоре для других приложений. */
export const ExternalEraseReportUcDef = UseCaseDef.define(ERASE_REPORT);
