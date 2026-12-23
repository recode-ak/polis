import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPeopleUcDef } from '../../../users/contract';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisFields, PolisState } from '../polis.state';

export const AcceptMemberUcDef = UseCaseDef.define({
  name: 'acceptMember',
  label: 'Принять человека',
  description:
    'Принимает человека в компанию, сразу с голосом или без него; основание говорит, за что. Имя, день, автор и основание видны всем и остаются в истории, даже когда человек уйдёт.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user'],
  visible: true,
  policy: PolisPolicy.rules.canLead,
  rules: [PolisRules.rules.personKnown],
  calls: [GetPeopleUcDef],
  input: actionInput({
    polisId: PolisState.entries.uuid,
    personId: PolisFields.personId,
    voice: PolisFields.voice,
    basis: PolisFields.basis,
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.PERSON_UNKNOWN,
    PolisErrors.ALREADY_MEMBER,
  ],
  emits: [PolisEvents.memberAccepted],
});
