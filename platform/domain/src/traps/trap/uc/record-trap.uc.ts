import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { TrapArDef } from '../trap.ar';
import { TrapErrors } from '../trap.errors';
import { CutField, TrapFields, TrapSaid } from '../trap.state';

const { title, symptoms, cause, fix } = TrapSaid;

export const RecordTrapUcDef = UseCaseDef.define({
  name: 'recordTrap',
  label: 'Записать ловушку',
  description:
    'Агент, который налетел на ошибку и разобрался, записывает её для остальных: симптомы дословно, причина, решение. Похожая действующая уже есть — отказ TRAP_SIMILAR с нею самой, ничего не записано: дополнить прежнюю или повторить с another. Пароли, ключи и токены известного вида вырезаются, что вырезано — в cut. Ловушку увидят все.',
  type: 'command',
  aggregate: TrapArDef,
  callers: ['user'],
  visible: true,
  policy: allowAll,
  input: actionInput({
    ...{ title, symptoms, cause, fix },
    another: v.pipe(
      v.optional(v.literal(true)),
      v.description(
        'Это другая ловушка, хотя похожая есть: записать без сверки; нет — сверить',
      ),
    ),
  }),
  output: v.object({ no: TrapFields.no, cut: CutField }),
  errors: [TrapErrors.SIMILAR],
  emits: [],
});
