import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPeopleUcDef } from '../../../users/contract';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisRules } from '../polis.rules';
import { PolisFields, PolisState } from '../polis.state';

/** Руководитель — вызывающий, день — часы: во входе их нет (строгая схема). */
export const RegisterPolisUcDef = UseCaseDef.define({
  name: 'registerPolis',
  label: 'Зарегистрировать компанию',
  description:
    'Заводит компанию: вызывающий становится руководителем и членом с голосом. Имена, даты и основания видны всем и остаются в истории. Описание тоже видно всем, но прежнего в истории не остаётся.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user'],
  visible: true,
  policy: allowAll,
  rules: [PolisRules.rules.personKnown, PolisRules.rules.nameFree],
  calls: [GetPeopleUcDef],
  input: actionInput({
    name: PolisFields.name,
    description: PolisState.entries.description,
  }),
  output: v.object({ polisId: PolisState.entries.uuid }),
  errors: [PolisErrors.PERSON_UNKNOWN, PolisErrors.NAME_TAKEN],
  emits: [PolisEvents.registered],
});
