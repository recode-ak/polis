import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisFields, PolisInputFields, PolisState } from '../polis.state';

export const RevokeVoiceUcDef = UseCaseDef.define({
  name: 'revokeVoice',
  label: 'Снять голос',
  description:
    'Снимает голос; человек остаётся членом, а организатор — организатором. У руководителя голос не снять: сначала передают руководство. Основание, день и автор видны всем и остаются в истории.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  input: actionInput({
    polisId: PolisState.entries.uuid,
    personId: PolisFields.personId,
    basis: PolisInputFields.basis,
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.LEADER_PROTECTED,
    PolisErrors.NOT_MEMBER,
    PolisErrors.VOICE_ABSENT,
  ],
  emits: [PolisEvents.voiceRevoked],
});
