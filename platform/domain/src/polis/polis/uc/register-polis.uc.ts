import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisRules } from '../polis.rules';
import { PolisInputFields, PolisState } from '../polis.state';

/**
 * Руководитель — вызывающий, день — часы: во входе их нет (строгая схема).
 * Людей не спрашивает: вызывающего уже узнал вход.
 */
export const RegisterPolisUcDef = UseCaseDef.define({
  name: 'registerPolis',
  label: 'Зарегистрировать компанию',
  description:
    'Заводит компанию: вызывающий становится руководителем, первым организатором и членом с голосом. Руководителя, и того, кто зарегистрировал, организаторы могут сменить. Имена, описание, даты и основания видны всем и остаются в истории.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user'],
  visible: true,
  policy: allowAll,
  rules: [PolisRules.rules.nameFree],
  input: actionInput({
    name: PolisInputFields.name,
    description: v.optional(PolisInputFields.description),
  }),
  output: v.object({ polisId: PolisState.entries.uuid }),
  errors: [PolisErrors.NAME_TAKEN],
  emits: [PolisEvents.registered, PolisEvents.described],
});
