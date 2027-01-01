import { actionInput } from '@polis/kernel';
import { F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import {
  GetProjectUcDef,
  ListDealsUcDef,
  ProjectErrors,
} from '../../../projects/contract';
import { ReportingMarkArDef } from '../reporting-mark.ar';
import { ReportingMarkPolicy } from '../reporting-mark.policy';
import { ReportingMarkRules } from '../reporting-mark.rules';
import { ReportingMarkField } from '../reporting-mark.state';

const SET_REPORTING_MARK = {
  name: 'setReportingMark',
  label: 'Пометить для отчётности',
  description:
    'Сказать polis, что за итогом дня внутрь этого дела или полиса не ходить: записей людей не берём, итог — присланное приложением через recordAppReport, не прислано — «Данных нет». Действует на всё внутри, со следующей сборки; собранного не меняет. Метка не скрывает: присланное видят все, и работу с агентами «Труд» принимает как прежде. Ставит и снимает организатор полиса, который управляет делом, из приложения-хозяина, или это приложение само, без человека. Та же метка второй раз ничего не меняет, закрытое дело — не отказ. Сняли свою, а помечено и снаружи — действует внешняя. Что действует сейчас, скажет getReportingMark.',
  type: 'command',
  aggregate: ReportingMarkArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ReportingMarkPolicy.rules.canMark,
  rules: [ReportingMarkRules.rules.markSentByOwner],
  input: v.pipe(
    actionInput({
      polisId: v.pipe(
        v.optional(F.uuid('полиса')),
        v.description('Пометить этот полис; нет — назван goalId'),
      ),
      goalId: v.pipe(
        v.optional(F.uuid('дела')),
        v.description(
          'Пометить эту цель или проект; у проекта метка встаёт на его полис. Нет — назван polisId',
        ),
      ),
      mark: v.pipe(
        v.nullable(ReportingMarkField),
        v.description(
          'auto — итог составляет само приложение; sensitive — сырое в polis не кладут, только очищенное; работают одинаково. null — снять',
        ),
      ),
    }),
    v.check(
      ({ goalId, polisId }) => !goalId !== !polisId,
      'Нужно одно из двух: goalId или polisId',
    ),
  ),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    ProjectErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
  ],
  emits: [],
} as const;

export const SetReportingMarkUcDef = UseCaseDef.define({
  ...SET_REPORTING_MARK,
  calls: [GetProjectUcDef, GetPolisUcDef, ListDealsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalSetReportingMarkUcDef =
  UseCaseDef.define(SET_REPORTING_MARK);
