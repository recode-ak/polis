import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';
import { AnswerFields } from './answer.state';

export const AnswerErrors = ErrorDef.define('ANSWER', {
  NOT_ASKED: {
    kind: 'not_found',
    label: 'Об этом не спрашивали',
    description:
      'Строки спрошенного с таким askedId нет, или она другого человека.',
  },
  FINISHED: {
    kind: 'conflict',
    label: 'Ответ закончен',
    description:
      '«Готово» уже нажато: так ответ не меняют. Ничего не записано.',
  },
  OFF_PATH: {
    kind: 'conflict',
    label: 'Этого вопроса сейчас нет',
    description:
      'Такого вопроса или части в листе нет, либо о таком человеке здесь не спрашивают. Ничего не записано. Что спрашивают сейчас, скажут steps в getMyAnswer.',
  },
  NO_SUCH_OPTION: {
    kind: 'conflict',
    label: 'Такого варианта нет',
    description: 'Варианта option в этом вопросе нет. Ничего не записано.',
    payload: v.object({
      option: F.sensitive(F.string('Код, которого в вопросе нет')),
    }),
  },
  DOES_NOT_FIT: {
    kind: 'conflict',
    label: 'Ответ не того вида',
    description:
      'Слова вместо выбора или наоборот, либо выбрано больше max. Ничего не записано.',
    payload: v.object({
      kind: F.picklist(
        ['words', 'choice'],
        'Как отвечают на этот вопрос: словами или выбором',
      ),
      max: v.pipe(
        v.optional(F.int('Сколько можно выбрать')),
        v.description('Сколько можно выбрать; нет — дело не в числе'),
      ),
    }),
  },
  NOT_WHOLE: {
    kind: 'conflict',
    label: 'Ответ не полон',
    description:
      'Обязательный вопрос не отвечен, или не решено, о ком говорить: назван первый такой. Ничего не записано. Бывает только у вопросов с required.',
    payload: v.object({
      part: AnswerFields.part,
      personId: F.sensitive(AnswerFields.personId),
      question: v.pipe(
        v.optional(AnswerFields.question),
        v.description('Код вопроса; нет — не решено, о ком говорить'),
      ),
    }),
  },
  REQUIRED: {
    kind: 'conflict',
    label: 'Вопрос обязательный',
    description:
      'Обязательный вопрос не пропускают. Ничего не записано. Бывает только у вопросов с required.',
  },
  TOO_LONG: {
    kind: 'conflict',
    label: 'Ответ слишком велик',
    description: 'Весь ответ больше 100 КБ. Ничего не записано. Сократи слова.',
  },
});
