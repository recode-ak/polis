import { actionInput } from '@polis/kernel';
import { F, UseCaseDef } from 'dmg-core';
import { RoundErrors } from '../../round/round.errors';
import { AnswerArDef } from '../answer.ar';
import { AnswerErrors } from '../answer.errors';
import { AnswerPolicy } from '../answer.policy';
import { AnswerFields } from '../answer.state';
import { CourseVo } from '../answer-course';
import { SaidInput } from '../said';

const SAVE_ANSWER = {
  name: 'saveAnswer',
  label: 'Сохранить ответ на вопрос',
  description:
    'Человек отвечает на один вопрос круга, где его спросили, из приложения, которое круг открыло; из другого — ACCESS_DENIED. Вызов несёт весь ответ на этот вопрос, поэтому сохранять можно после каждого нажатия, а повтор безвреден. Место называют part и question, а в части о людях ещё personId: шаги, которые спрашивают сейчас, — в steps. Меньше min — сохраняется, но вопрос не закрыт. Ответ открывает и скрывает вопросы с showIf; скрылся вопрос — его ответ снят. До конца круга сказанное видит только он сам. Ответ — ход: что сказано и сколько осталось. Закончить — finishAnswer; после него правят через reviseAnswer.',
  type: 'command',
  aggregate: AnswerArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: AnswerPolicy.rules.isPerson,
  rules: [],
  input: actionInput({
    askedId: AnswerFields.askedId,
    part: AnswerFields.part,
    personId: F.sensitive(AnswerFields.personId),
    question: AnswerFields.question,
    said: SaidInput,
  }),
  output: CourseVo,
  errors: [
    AnswerErrors.NOT_ASKED,
    RoundErrors.CLOSED,
    AnswerErrors.FINISHED,
    AnswerErrors.OFF_PATH,
    AnswerErrors.NO_SUCH_OPTION,
    AnswerErrors.DOES_NOT_FIT,
    AnswerErrors.REQUIRED,
    AnswerErrors.TOO_LONG,
  ],
  emits: [],
} as const;

export const SaveAnswerUcDef = UseCaseDef.define(SAVE_ANSWER);

/** Та же операция в договоре для других приложений. */
export const ExternalSaveAnswerUcDef = UseCaseDef.define(SAVE_ANSWER);
