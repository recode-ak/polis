import { actionInput } from '@polis/kernel';
import { F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ChangedField, TouchedFields } from '../../round/touched';
import { AnswerArDef } from '../answer.ar';
import { AnswerErrors } from '../answer.errors';
import { AnswerPolicy } from '../answer.policy';
import { AnswerFields } from '../answer.state';
import { SaidInput } from '../said';

const REVISE_ANSWER = {
  name: 'reviseAnswer',
  label: 'Поправить ответ',
  description:
    'Спрошенный правит один вопрос законченного ответа — из приложения, которое круг открыло; из другого — ACCESS_DENIED. Можно в любой день, и когда полис закрыт. Место и слова — как в saveAnswer. Прежнее не пропадает: когда круг закрыт, его видят все, с днём правки, а у нового — его день, at. Сколько людей ответило, от правки не меняется. Людей не добавить и не убрать. Обязательный вопрос не снять; открыла правка новый обязательный — отвечать на него не требуется. Повтор безвреден: changed: false. Не нажал «Готово» — saveAnswer. about — все, о ком в ответе что-то сказано, а не только о ком правка.',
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
  output: v.object({ ...TouchedFields, changed: ChangedField }),
  errors: [
    AnswerErrors.NOT_ASKED,
    AnswerErrors.NOT_FINISHED,
    AnswerErrors.ERASED,
    AnswerErrors.OFF_PATH,
    AnswerErrors.NO_SUCH_OPTION,
    AnswerErrors.DOES_NOT_FIT,
    AnswerErrors.REQUIRED,
    AnswerErrors.TOO_LONG,
  ],
  emits: [],
} as const;

export const ReviseAnswerUcDef = UseCaseDef.define(REVISE_ANSWER);

/** Та же операция в договоре для других приложений. */
export const ExternalReviseAnswerUcDef = UseCaseDef.define(REVISE_ANSWER);
