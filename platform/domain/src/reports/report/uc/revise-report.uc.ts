import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ReportArDef } from '../report.ar';
import { ReportErrors } from '../report.errors';
import { ReportPolicy } from '../report.policy';
import { ReportInputFields, ReportState } from '../report.state';

const REVISE_REPORT = {
  name: 'reviseReport',
  label: 'Исправить отчёт',
  description:
    'Меняет слова отчёта, за день или за неделю, целиком: не названы строки о людях, people, или минуты, minutes, — их больше нет. Строк о людях и минут у отчёта за неделю нет. Минуты — только у отчёта приложения; в отчёте о человеке — до 1440. Прежние слова остаются видны рядом с новыми; попало личное — eraseReport. Может только тот, кто записал: человек — и после выхода из полиса, приложение — само, без человека, и после смены хозяина; закрытый полис и чужой хозяин не мешают. Дни, место и чей труд не меняют: ошибся — сотри и запиши заново с другим id. Стёртый отчёт не исправить.',
  type: 'command',
  aggregate: ReportArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ReportPolicy.rules.canAmend,
  input: actionInput({
    reportId: ReportState.entries.uuid,
    ...ReportInputFields,
  }),
  output: v.object({}),
  errors: [
    ReportErrors.NOT_FOUND,
    ReportErrors.ERASED,
    ReportErrors.NOT_SUMMARY,
    ReportErrors.NO_MINUTES,
    ReportErrors.OVER_DAY,
    ReportErrors.NOTHING_CHANGED,
  ],
  emits: [],
} as const;

/** День правки — часы. */
export const ReviseReportUcDef = UseCaseDef.define(REVISE_REPORT);

/** Та же операция в договоре для других приложений. */
export const ExternalReviseReportUcDef = UseCaseDef.define(REVISE_REPORT);
