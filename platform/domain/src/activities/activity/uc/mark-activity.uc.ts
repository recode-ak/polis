import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ActivityArDef } from '../activity.ar';
import { ActivityErrors } from '../activity.errors';
import { MarkActivityInput, PersonView } from '../activity.state';

/** Право — приложение, которое завело: его проверяет сама операция. */
const MARK_ACTIVITY = {
  name: 'markActivity',
  label: 'Отметить человека',
  description:
    'Отметить, что человек взял, сделал, отказался или что его просят снова. Зовёт приложение, которое завело мероприятие; прочим — ACCESS_DENIED; кто из людей вправе отметить, решает оно. Кто поставил — by: человек за вызовом, а нет его — приложение. taken меняет, если человека звали, он отказался или в списке его не было; declined — если звали, взял или просят снова; again — если сейчас done и at не раньше него; done — всегда, кроме трёх случаев: уже done с тем же ответом (узнаётся по code) или ответ не назван; at раньше последнего again; at раньше последнего done с ответом. Иначе changed: false, и это не ошибка: повтор и запоздалый опрос безвредны. done без ответа принимается; ответ, пришедший потом, дописывается в ту же отметку: by прежний, at — названный. Другой ответ поверх ответа — новая отметка. again ответ снимает. Человек сказал sayAbsent — меняет только done от его же имени, прочие отметки и чужое done — changed: false. Прежние отметки остаются в marks, их видят все. Человека нет в списке — taken и done добавят его, если названо as, а again и declined ничего не меняют. Для задачи бери since из ответа, а не своё время: будущее polis заменяет нынешним.',
  type: 'command',
  aggregate: ActivityArDef,
  callers: ['system'],
  visible: true,
  policy: allowAll,
  rules: [],
  input: MarkActivityInput,
  output: v.object({
    changed: F.boolean('Записано ли что-то сейчас; false — всё как было'),
    state: v.pipe(
      v.optional(PersonView.entries.state),
      v.description('Где человек теперь; нет — его нет в списке'),
    ),
    since: v.pipe(
      v.optional(PersonView.entries.since),
      v.description('С какого мига; нет — его нет в списке'),
    ),
    answer: PersonView.entries.answer,
  }),
  errors: [
    ActivityErrors.NOT_FOUND,
    ActivityErrors.CLOSED,
    ActivityErrors.ROLE_NEEDED,
    ActivityErrors.TOO_MANY,
  ],
  emits: [],
} as const;

export const MarkActivityUcDef = UseCaseDef.define(MARK_ACTIVITY);

/** Та же операция в договоре для других приложений. */
export const ExternalMarkActivityUcDef = UseCaseDef.define(MARK_ACTIVITY);
