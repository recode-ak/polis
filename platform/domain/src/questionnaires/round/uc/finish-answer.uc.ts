import { actionInput } from '@polis/kernel';
import { F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { CloseAppTaskUcDef } from '../../../projects/contract';
import { AnswerErrors } from '../../answer/answer.errors';
import { AnswerPolicy } from '../../answer/answer.policy';
import { RoundArDef } from '../round.ar';
import { RoundErrors } from '../round.errors';
import { RoundFields } from '../round.state';
import { RoundNoticeEvents } from '../round-notice.events';

const FINISH_ANSWER = {
  name: 'finishAnswer',
  label: 'Закончить ответ',
  description:
    'Человек нажал «Готово»: больше он в этом круге не отвечает, его задача закрыта исходом done. Можно и ничего не сказав: задача закроется, а в «ответили» он не войдёт. С «Готово» слова остаются в polis: дальше их правят через reviseAnswer и стирают через eraseAnswer, но исправленное и стёртое, когда круг закрыт, прочтёт любой, с днём. Предупреди об этом человека до нажатия. Не отвечен обязательный вопрос или в его части не решено, о ком говорить, — ANSWER_NOT_WHOLE с первым таким; прочее можно оставить. Последнее «Готово» закрывает круг: ответы видны всем, приложению уходит весть closed. Повтор безвреден и отвечает то же, и когда круг уже закрыт. SERVER_INTERNAL — исход неизвестен, повтори; любой другой отказ значит, что «Готово» не записано. Записано, а задача не закрылась — её закроет polis, обычно в пределах минуты.',
  type: 'command',
  aggregate: RoundArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: AnswerPolicy.rules.isPerson,
  rules: [],
  input: actionInput({ askedId: RoundFields.asked.askedId }),
  output: v.object({
    roundClosed: F.boolean('Закрыт ли круг сейчас'),
    answered: F.boolean('Сказал ли хоть что-то'),
  }),
  errors: [AnswerErrors.NOT_ASKED, RoundErrors.CLOSED, AnswerErrors.NOT_WHOLE],
  emits: [RoundNoticeEvents.closed],
} as const;

export const FinishAnswerUcDef = UseCaseDef.define({
  ...FINISH_ANSWER,
  calls: [CloseAppTaskUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalFinishAnswerUcDef = UseCaseDef.define(FINISH_ANSWER);
