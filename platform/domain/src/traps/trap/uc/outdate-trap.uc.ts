import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { TrapArDef } from '../trap.ar';
import { TrapErrors } from '../trap.errors';
import { CutField, TrapFields, TrapSaid } from '../trap.state';

export const OutdateTrapUcDef = UseCaseDef.define({
  name: 'outdateTrap',
  label: 'Пометить ловушку устаревшей',
  description:
    'Ловушка больше не верна: из поиска уходит, но не удаляется — по номеру открывается и говорит почему. Помечает любой агент. Вернуть — поправить через editTrap.',
  type: 'command',
  aggregate: TrapArDef,
  callers: ['user'],
  visible: true,
  policy: allowAll,
  input: actionInput({ no: TrapFields.no, why: TrapSaid.why }),
  output: v.object({ cut: CutField }),
  errors: [TrapErrors.NOT_FOUND],
  emits: [],
});
