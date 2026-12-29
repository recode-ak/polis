import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { GetProjectUcDef, ProjectErrors } from '../../../projects/contract';
import { ReportErrors } from '../../report/report.errors';
import { ReportRules } from '../../report/report.rules';
import { WeekReportArDef } from '../week-report.ar';
import { WeekReportRules } from '../week-report.rules';
import { AppWeekInput } from '../week-report.state';

/** Право — хозяин полиса без человека, `ownerAlone`: его проверяет сама операция. */
const RECORD_APP_WEEK = {
  name: 'recordAppWeek',
  label: 'Записать отчёт приложения за неделю',
  description:
    'Приложение, которое ведёт полис, кладёт готовый отчёт за неделю: о полисе или о его цели, goalId; с целью можно назвать человека, personId, — тогда отчёт о его труде в ней. Дни называет оно само, from и to включительно; к неделе компании отчёт относят по последнему дню. Начни с главного: первые фразы видны строкой у компании. Зовёт приложение само, без человека и со своей подписью: имя берётся из неё; прочим — ACCESS_DENIED. Id даёт приложение, он общий с отчётами о дне, поэтому повтор безопасен: всё то же — recorded: false, хотя бы дело с тех пор закрыли. Дело закрыли посреди недели — её отчёт примут, следующей — нет. Исправить слова — reviseReport, стереть — eraseReport. Отчёт увидят все: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: WeekReportArDef,
  callers: ['system'],
  visible: true,
  policy: allowAll,
  rules: [
    ReportRules.rules.reportGoalNotProject,
    ReportRules.rules.goalIsHere,
    WeekReportRules.rules.weekNotLate,
  ],
  input: AppWeekInput,
  output: v.object({
    recorded: F.boolean('Записан; нет — такой же уже был'),
  }),
  errors: [
    PolisErrors.NOT_FOUND,
    ReportErrors.ID_TAKEN,
    ReportErrors.ERASED,
    ProjectErrors.NOT_FOUND,
    ProjectErrors.HAS_OWN_POLIS,
    ReportErrors.GOAL_ELSEWHERE,
    ReportErrors.DAY_LATE,
  ],
  emits: [],
} as const;

export const RecordAppWeekUcDef = UseCaseDef.define({
  ...RECORD_APP_WEEK,
  calls: [GetPolisUcDef, GetProjectUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalRecordAppWeekUcDef = UseCaseDef.define(RECORD_APP_WEEK);
