import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { RoundFields } from '../../round/round.state';
import { AnswerArDef } from '../answer.ar';
import { AnswerErrors } from '../answer.errors';
import { AnswerPolicy } from '../answer.policy';
import { AnswerFields } from '../answer.state';
import { CourseVo } from '../answer-course';

const GET_MY_ANSWER = {
  name: 'getMyAnswer',
  label: 'Мой ответ в круге',
  description:
    'Всё, что нужно экрану ответа: повод, открыт ли круг, лист вопросов, о ком спрашивают, и ход — что уже сказано и что осталось. Отдаётся только самому спрошенному; чужая строка для него — ANSWER_NOT_ASKED. Работает и после «Готово», и когда круг закрыт. Какой вопрос показать, скажут steps: в них ровно то, что спрашивают сейчас, по порядку.',
  type: 'query',
  aggregate: AnswerArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: AnswerPolicy.rules.isPerson,
  input: actionInput({ askedId: AnswerFields.askedId }),
  output: v.object({
    askedId: AnswerFields.askedId,
    round: v.pipe(
      v.object({
        roundId: RoundFields.roundId,
        app: RoundFields.app,
        polisId: RoundFields.polisId,
        occasion: RoundFields.occasion,
        refs: RoundFields.refs,
        personal: RoundFields.personal,
        openedAt: RoundFields.openedAt,
        expiresAt: RoundFields.expiresAt,
        closed: RoundFields.closed,
      }),
      v.description('Круг, без остальных спрошенных'),
    ),
    sheet: v.pipe(RoundFields.sheet, v.description('Лист вопросов')),
    people: RoundFields.asked.people,
    wordsOf: RoundFields.asked.wordsOf,
    answer: v.pipe(CourseVo, v.description('Ход ответа')),
  }),
  errors: [AnswerErrors.NOT_ASKED],
} as const;

export const GetMyAnswerUcDef = UseCaseDef.define(GET_MY_ANSWER);

/** Та же операция в договоре для других приложений. */
export const ExternalGetMyAnswerUcDef = UseCaseDef.define(GET_MY_ANSWER);
