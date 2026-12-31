import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';
import { AnswerFields } from './answer.state';

const strangerOf = (what: string) =>
  v.pipe(F.sensitive(F.uuid('человека')), v.description(what));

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
      '«Готово» уже нажато: дальше правят через reviseAnswer. Ничего не записано.',
  },
  NOT_FINISHED: {
    kind: 'conflict',
    label: 'Ответ не закончен',
    description:
      '«Готово» не нажато. Править — saveAnswer; стереть черновик можно, когда круг закроется. Ничего не записано.',
  },
  ERASED: {
    kind: 'conflict',
    label: 'Ответ стёрт',
    description:
      'Человек стёр ответ: дальше его не меняют. Ничего не записано.',
    payload: v.object({ erasedAt: F.timestamp('стирания') }),
  },
  OFF_PATH: {
    kind: 'conflict',
    label: 'Этого вопроса сейчас нет',
    description:
      'Такого вопроса или части в листе нет, условие вопроса не выполнено, о таком человеке здесь не спрашивают или его ещё не отметили, либо в части никого не отмечают. Ничего не записано. Что спрашивают сейчас, скажут steps в getMyAnswer.',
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
      'Слова вместо выбора или наоборот, выбрано больше max, либо уточнение не к выбранному варианту или к тому, который его не просит. Ничего не записано.',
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
      'Обязательный вопрос не пропускают, а в законченном ответе и не снимают. Ничего не записано. Бывает только у вопросов с required.',
  },
  CANNOT_ADD: {
    kind: 'conflict',
    label: 'Этого человека не добавить',
    description:
      'Человека personId в списке части нет, а добавлять она не разрешает. Ничего не записано.',
    payload: v.object({ personId: strangerOf('Кого нет в списке') }),
  },
  PERSON_UNKNOWN: {
    kind: 'not_found',
    label: 'Человек не найден',
    description:
      'Добавленного человека personId сервис людей не знает. Ничего не записано.',
    payload: v.object({ personId: strangerOf('Кого не знают') }),
  },
  TOO_LONG: {
    kind: 'conflict',
    label: 'Слишком много слов',
    description:
      'Ответ больше 100 КБ или своё слово больше 20 КБ — со всеми прежними редакциями. Ничего не записано. Сократи слова.',
  },
});
