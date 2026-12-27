import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisFields, PolisInputFields, PolisState } from '../polis.state';

export const RevokeVoiceUcDef = UseCaseDef.define({
  name: 'revokeVoice',
  label: 'Снять голос',
  description:
    'Снимает голос; человек остаётся членом. У организатора голос не снять: сначала его выводят из организаторов, а руководитель до этого передаёт руководство. Основание, день и автор видны всем и остаются в истории.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  rules: [PolisRules.rules.sentByOwner],
  input: actionInput({
    polisId: PolisState.entries.uuid,
    personId: PolisFields.personId,
    basis: PolisInputFields.basis,
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.CLOSED,
    PolisErrors.LEADER_PROTECTED,
    PolisErrors.NOT_MEMBER,
    PolisErrors.ORGANIZER_NEEDS_VOICE,
    PolisErrors.VOICE_ABSENT,
  ],
  emits: [PolisEvents.voiceRevoked],
});
