import { actionInput, TextFields, TextLimits } from '@polis/kernel';
import { F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { AnswerErrors } from '../../answer/answer.errors';
import { AnswerPolicy } from '../../answer/answer.policy';
import { RoundArDef } from '../round.ar';
import { RoundErrors } from '../round.errors';
import { RoundFields } from '../round.state';
import { ChangedField, TouchedFields } from '../touched';

const SAY_OWN_WORD = {
  name: 'sayOwnWord',
  label: 'Сказать своё слово',
  description:
    'Человек, о ком в закрытом круге сказал кто-то другой, ставит рядом своё слово — из приложения, которое круг открыло; из другого — ACCESS_DENIED. Чужие слова не меняются. Слово одно на человека в круге: новое сменяет старое, а прежнее остаётся рядом, с днём. Повтор безвреден: changed: false. Видят все, в getRound и listPersonAnswers. Можно и когда полис закрыт.',
  type: 'command',
  aggregate: RoundArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: AnswerPolicy.rules.isSelf,
  rules: [],
  input: actionInput({
    roundId: RoundFields.roundId,
    text: v.pipe(
      F.sensitive(TextLimits.block(TextFields.block('Своё слово'))),
      v.description('Своё слово, до 4000 знаков'),
    ),
  }),
  output: v.object({ ...TouchedFields, changed: ChangedField }),
  errors: [
    RoundErrors.NOT_FOUND,
    RoundErrors.STILL_OPEN,
    RoundErrors.NOTHING_ABOUT_YOU,
    AnswerErrors.TOO_LONG,
  ],
  emits: [],
} as const;

export const SayOwnWordUcDef = UseCaseDef.define(SAY_OWN_WORD);

/** Та же операция в договоре для других приложений. */
export const ExternalSayOwnWordUcDef = UseCaseDef.define(SAY_OWN_WORD);
