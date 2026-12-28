import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '../../../polis/contract';
import { GetProjectUcDef, ProjectErrors } from '../../../projects/contract';
import { ReportArDef } from '../report.ar';
import { ReportErrors } from '../report.errors';
import { ReportPolicy } from '../report.policy';
import { ReportRules } from '../report.rules';
import { NewReportInput } from '../report.state';
import { RecordAppReportUcDef } from './record-app-report.uc';

const WRITE_REPORT = {
  name: 'writeReport',
  label: 'Написать отчёт о своей работе',
  description:
    'Человек записывает, что сделал за день: к полису или к его цели, goalId. Пишет только о себе — член полиса или его нынешний участник; чужой труд отмечают задачей. У полиса назван хозяин — писать можно только из этого приложения. Id даёт клиент, поэтому повтор безопасен: всё то же — recorded: false, и второй записи нет, хотя бы дело с тех пор закрыли. В закрытой цели и в закрытом полисе пишут за день не позже следующего после закрытия. Исправить слова — reviseReport, стереть — eraseReport. Отчёт увидят все: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ReportArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ReportPolicy.rules.canWrite,
  rules: [
    ReportRules.rules.reportGoalNotProject,
    ReportRules.rules.goalIsHere,
    ReportRules.rules.dayNotLate,
  ],
  input: actionInput(NewReportInput),
  output: RecordAppReportUcDef.output,
  errors: [
    PolisErrors.NOT_FOUND,
    ReportErrors.ID_TAKEN,
    ReportErrors.ERASED,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.NOT_FOUND,
    ProjectErrors.HAS_OWN_POLIS,
    ReportErrors.GOAL_ELSEWHERE,
    ReportErrors.DAY_LATE,
  ],
  emits: [],
} as const;

export const WriteReportUcDef = UseCaseDef.define({
  ...WRITE_REPORT,
  calls: [GetPolisUcDef, GetParticipantsUcDef, GetProjectUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalWriteReportUcDef = UseCaseDef.define(WRITE_REPORT);
