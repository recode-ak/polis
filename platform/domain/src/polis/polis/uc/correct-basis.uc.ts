import { actionInput, TextFields } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisFields, PolisState } from '../polis.state';

/**
 * Запись называют номером из истории; день исправления — часы. Предела у
 * `basis` во входе нет намеренно: он зависит от записи, а её вход не видит, —
 * проверяет операция. Общий предел советовал бы здесь неверное.
 */
export const CorrectBasisUcDef = UseCaseDef.define({
  name: 'correctBasis',
  label: 'Исправить основание',
  description:
    'Меняет слова основания в своей записи: чужое не исправить, даже организатору. Вид и предел — как у самой записи: в одну строку до 500 знаков, у смены руководителя — в несколько строк до 4000. Прежние слова остаются в истории и видны всем, а само исправление — ещё одна запись: кто, когда, что было.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canCorrect,
  input: actionInput({
    polisId: PolisState.entries.uuid,
    record: PolisFields.recordNo,
    basis: TextFields.block(
      'Новое основание: в одну строку до 500 знаков, у смены руководителя — в несколько строк до 4000',
    ),
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.RECORD_NOT_FOUND,
    PolisErrors.BASIS_ABSENT,
    PolisErrors.BASIS_SAME,
  ],
  emits: [PolisEvents.wordsCorrected],
});
