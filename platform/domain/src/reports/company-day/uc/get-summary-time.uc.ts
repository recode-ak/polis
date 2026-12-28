import { actionInput, PersonVo } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ListPolisesUcDef, PolisErrors } from '../../../polis/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { CompanyDayArDef } from '../company-day.ar';
import { SummaryTimeFields } from '../company-day.state';

/** Открыто всем, и гостю, как и сам итог. */
const GET_SUMMARY_TIME = {
  name: 'getSummaryTime',
  label: 'Час итога дня',
  description:
    'В котором часу и по какому поясу собирают итог дня: у компании, внутри которой стоит названный полис, или у него самого, если компания — он. Компания часа не называла — действует 5:00 по Asia/Oral, и named нет.',
  type: 'query',
  aggregate: CompanyDayArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: actionInput({
    polisId: v.pipe(
      F.uuid('полиса'),
      v.description('Любой полис: компания, подразделение или проект'),
    ),
  }),
  output: v.object({
    company: v.pipe(
      v.object({
        polisId: F.uuid('компании'),
        name: F.string('Имя компании сейчас'),
      }),
      v.description('Чей это час: ближайшая компания, считая сам полис'),
    ),
    ...SummaryTimeFields,
    named: v.pipe(
      v.optional(
        v.object({ by: PersonVo, at: F.timestamp('когда час назвали') }),
      ),
      v.description('Кто и когда назвал час; нет — не называли'),
    ),
    next: v.pipe(
      F.timestamp('следующего итога'),
      v.description(
        'Миг, которого ждёт следующий итог; сам он появляется позже: его ещё собирают',
      ),
    ),
  }),
  errors: [PolisErrors.NOT_FOUND],
} as const;

export const GetSummaryTimeUcDef = UseCaseDef.define({
  ...GET_SUMMARY_TIME,
  calls: [ListPolisesUcDef, GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalGetSummaryTimeUcDef = UseCaseDef.define(GET_SUMMARY_TIME);
