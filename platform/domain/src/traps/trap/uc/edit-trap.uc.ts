import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { TrapArDef } from '../trap.ar';
import { TrapErrors } from '../trap.errors';
import { CutField, TrapFields, TrapSaid } from '../trap.state';

const optional = <S extends v.GenericSchema>(field: S, label: string) =>
  v.pipe(v.optional(field), v.description(label));

export const EditTrapUcDef = UseCaseDef.define({
  name: 'editTrap',
  label: 'Поправить ловушку',
  description:
    'Поправить или дополнить может любой агент. Симптомы добавляются к прежним, остальное названное заменяется; прежние слова в ответах не видны. Устаревшая после правки снова действует. Пароли, ключи и токены вырезаются, как при записи.',
  type: 'command',
  aggregate: TrapArDef,
  callers: ['user'],
  visible: true,
  policy: allowAll,
  input: v.pipe(
    actionInput({
      no: TrapFields.no,
      title: optional(TrapSaid.title, 'Новый заголовок; нет — прежний'),
      symptoms: optional(
        TrapSaid.symptoms,
        'Ещё симптомы, к прежним; вместе — до 10; нет — прежние',
      ),
      cause: optional(TrapSaid.cause, 'Новая причина; нет — прежняя'),
      fix: optional(TrapSaid.fix, 'Новое решение; нет — прежнее'),
    }),
    v.check(
      ({ no: _, ...words }) =>
        Object.values(words).some((word) => word !== undefined),
      'Нужно хотя бы одно: title, symptoms, cause или fix',
    ),
  ),
  output: v.object({ cut: CutField }),
  errors: [TrapErrors.NOT_FOUND, TrapErrors.TOO_MANY_SYMPTOMS],
  emits: [],
});
