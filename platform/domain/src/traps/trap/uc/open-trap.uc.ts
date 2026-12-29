import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { TrapArDef } from '../trap.ar';
import { TrapErrors } from '../trap.errors';
import { TrapFields, TrapVo } from '../trap.state';

export const OpenTrapUcDef = UseCaseDef.define({
  name: 'openTrap',
  label: 'Открыть ловушку',
  description:
    'Ловушка целиком: симптомы, причина, решение, чей агент записал и правил, устарела ли и почему. Открывается и устаревшая. Действие, а не чтение: растёт счёт открытий — по нему видно, пользуются ли базой.',
  type: 'command',
  aggregate: TrapArDef,
  callers: ['user'],
  visible: true,
  policy: allowAll,
  calls: [GetUsersByIdsUcDef],
  input: actionInput({ no: TrapFields.no }),
  output: TrapVo,
  errors: [TrapErrors.NOT_FOUND],
  emits: [],
});
