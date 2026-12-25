import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisPolicy } from '../polis.policy';
import { PolisFields, PolisInputFields, PolisState } from '../polis.state';

/** Запись называют номером из истории; день исправления — часы. */
export const CorrectBasisUcDef = UseCaseDef.define({
  name: 'correctBasis',
  label: 'Исправить основание',
  description:
    'Меняет слова основания в своей записи: чужое не исправить, даже руководителю. Прежние слова и день исправления остаются в истории и видны всем.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canCorrect,
  input: actionInput({
    polisId: PolisState.entries.uuid,
    record: PolisFields.recordNo,
    basis: PolisInputFields.basis,
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.RECORD_NOT_FOUND,
    PolisErrors.BASIS_ABSENT,
    PolisErrors.BASIS_SAME,
  ],
  emits: [],
});
