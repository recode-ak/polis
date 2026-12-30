import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { AnswerPolicy } from '../../answer/answer.policy';
import { RoundArDef } from '../round.ar';
import { RoundErrors } from '../round.errors';
import { RoundFields } from '../round.state';
import { TouchedFields } from '../touched';

const ERASE_OWN_WORD = {
  name: 'eraseOwnWord',
  label: 'Стереть своё слово',
  description:
    'Человек стирает своё слово в круге — из приложения, которое круг открыло; из другого — ACCESS_DENIED. Слово не пропадает: в чтениях остаются день стирания и прежнее, а text нет. Сказать заново можно, sayOwnWord. Повтор безвреден; не говорил никогда — ROUND_NO_OWN_WORD.',
  type: 'command',
  aggregate: RoundArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: AnswerPolicy.rules.isSelf,
  rules: [],
  input: actionInput({ roundId: RoundFields.roundId }),
  output: v.object(TouchedFields),
  errors: [RoundErrors.NOT_FOUND, RoundErrors.NO_OWN_WORD],
  emits: [],
} as const;

export const EraseOwnWordUcDef = UseCaseDef.define(ERASE_OWN_WORD);

/** Та же операция в договоре для других приложений. */
export const ExternalEraseOwnWordUcDef = UseCaseDef.define(ERASE_OWN_WORD);
