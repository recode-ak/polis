import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisRules } from '../polis.rules';
import { FoundingFields, PolisInputFields, PolisState } from '../polis.state';

/** Кто завёл — вызывающий, день — часы: во входе их нет (строгая схема). */
export const RegisterPolisUcDef = UseCaseDef.define({
  name: 'registerPolis',
  label: 'Зарегистрировать компанию',
  description:
    'Заводит компанию, что стоит сама. Руководитель — кого назвали: он организатор и член с голосом; другие названные организаторы — тоже члены с голосом. Вызывающий сам собой в компанию не входит: хочет вести её — называет себя. Руководителя организаторы могут сменить. Можно сразу назвать приложение-хозяина — имя из listApps; не назвали — его нет. Имена, описание, даты и основания видны всем и остаются в истории. Сервис людей не ответил, а раньше polis кого-то из названных не видел, — отказ SERVICE_UNAVAILABLE, где `service` — «user»: ничего не записано, повторить можно.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user'],
  visible: true,
  policy: allowAll,
  rules: [PolisRules.rules.nameFree, PolisRules.rules.personKnown],
  input: actionInput({
    name: PolisInputFields.name,
    description: v.optional(PolisInputFields.description),
    ...FoundingFields,
  }),
  output: v.object({ polisId: PolisState.entries.uuid }),
  errors: [PolisErrors.NAME_TAKEN, PolisErrors.PERSON_UNKNOWN],
  emits: [
    PolisEvents.registered,
    PolisEvents.described,
    PolisEvents.accepted,
    PolisEvents.organizerAdded,
  ],
  calls: [GetUsersByIdsUcDef],
});
