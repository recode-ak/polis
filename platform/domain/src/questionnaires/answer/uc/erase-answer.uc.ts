import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { TouchedFields } from '../../round/touched';
import { AnswerArDef } from '../answer.ar';
import { AnswerErrors } from '../answer.errors';
import { AnswerPolicy } from '../answer.policy';
import { AnswerFields } from '../answer.state';

const ERASE_ANSWER = {
  name: 'eraseAnswer',
  label: 'Стереть ответ',
  description:
    'Спрошенный стирает свой ответ целиком — из приложения, которое круг открыло; из другого — ACCESS_DENIED. Слова не пропадают: ответ помечен стёртым, с днём, а сказанное становится прежним, и в закрытом круге его прочтёт любой через getRound. Законченный — в любой день, и когда полис закрыт; черновик — когда круг закрыт, до того ANSWER_NOT_FINISHED. Сколько людей ответило — не меняется. Вернуть ответ или дописать нельзя. Повтор безвреден. Не сохранял ничего — стирать нечего, и метки нет. У черновика about пуст: другим он не виден, и стёртый тоже.',
  type: 'command',
  aggregate: AnswerArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: AnswerPolicy.rules.isPerson,
  rules: [],
  input: actionInput({ askedId: AnswerFields.askedId }),
  output: v.object(TouchedFields),
  errors: [AnswerErrors.NOT_ASKED, AnswerErrors.NOT_FINISHED],
  emits: [],
} as const;

export const EraseAnswerUcDef = UseCaseDef.define(ERASE_ANSWER);

/** Та же операция в договоре для других приложений. */
export const ExternalEraseAnswerUcDef = UseCaseDef.define(ERASE_ANSWER);
