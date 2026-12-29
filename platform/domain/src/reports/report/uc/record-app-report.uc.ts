import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { GetProjectUcDef, ProjectErrors } from '../../../projects/contract';
import { ReportArDef } from '../report.ar';
import { ReportErrors } from '../report.errors';
import { ReportRules } from '../report.rules';
import { AppReportInput } from '../report.state';

/** Право — хозяин полиса без человека, `ownerAlone`: его проверяет сама операция. */
const RECORD_APP_REPORT = {
  name: 'recordAppReport',
  label: 'Записать отчёт приложения',
  description:
    'Приложение, которое ведёт полис, записывает, что сделано за день: к полису или к его цели, goalId. personId — о труде одного человека; без него отчёт общий, и в people можно назвать строки о людях. Время людей — в minutes: у общего — всех вместе, у отчёта о человеке — его, до 1440. Состоят ли они в полисе, не проверяется. Зовёт его приложение само, без человека и со своей подписью: имя берётся из неё; прочим — ACCESS_DENIED. Id даёт приложение, поэтому повтор безопасен: всё то же — recorded: false, и второй записи нет, хотя бы дело с тех пор закрыли. В закрытой цели и в закрытом полисе пишут за день не позже следующего после закрытия. Исправить слова — reviseReport, стереть — eraseReport. Отчёт увидят все: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ReportArDef,
  callers: ['system'],
  visible: true,
  policy: allowAll,
  rules: [
    ReportRules.rules.reportGoalNotProject,
    ReportRules.rules.goalIsHere,
    ReportRules.rules.dayNotLate,
  ],
  input: AppReportInput,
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

export const RecordAppReportUcDef = UseCaseDef.define({
  ...RECORD_APP_REPORT,
  calls: [GetPolisUcDef, GetProjectUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalRecordAppReportUcDef =
  UseCaseDef.define(RECORD_APP_REPORT);
