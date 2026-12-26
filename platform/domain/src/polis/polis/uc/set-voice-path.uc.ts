import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisInputFields, PolisState } from '../polis.state';

export const SetVoicePathUcDef = UseCaseDef.define({
  name: 'setVoicePath',
  label: 'Записать путь к голосу',
  description:
    'Записывает, как в компании получают голос. Действует со дня записи; прежняя редакция, день и автор остаются в истории и видны всем.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  rules: [PolisRules.rules.sentByOwner],
  input: actionInput({
    polisId: PolisState.entries.uuid,
    text: PolisInputFields.voicePath,
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.CLOSED,
    PolisErrors.VOICE_PATH_SAME,
  ],
  emits: [PolisEvents.voicePath],
});
