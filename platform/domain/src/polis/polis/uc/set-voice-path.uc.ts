import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisPolicy } from '../polis.policy';
import { PolisInputFields, PolisState } from '../polis.state';

export const SetVoicePathUcDef = UseCaseDef.define({
  name: 'setVoicePath',
  label: 'Записать путь к голосу',
  description:
    'Записывает, как в компании получают голос. Действует со дня записи; прежняя редакция остаётся в истории и видна всем.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user'],
  visible: true,
  policy: PolisPolicy.rules.canLead,
  input: actionInput({
    polisId: PolisState.entries.uuid,
    text: PolisInputFields.voicePath,
  }),
  output: v.object({}),
  errors: [PolisErrors.NOT_FOUND, PolisErrors.VOICE_PATH_SAME],
  emits: [],
});
