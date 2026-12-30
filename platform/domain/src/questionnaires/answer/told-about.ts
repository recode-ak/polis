import { TextFields } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import { GoneFields } from '../gone';
import type { AskedSheet } from '../round/round.ar';
import { optionOf, type Question, traitOf } from '../round/round-sheet';
import type { AnswerAr } from './answer.ar';
import {
  type AnswerState,
  type Place,
  type PreviousAt,
  type SaidAt,
  SaidDayField,
} from './answer.state';
import { isAt } from './answer-course';
import { isAnswer, type Said } from './said';

const { clarify: _, ...optionFields } = optionOf(TextFields.line).entries;

const AnsweredFields = {
  options: v.pipe(
    v.optional(
      v.array(
        v.object({
          ...optionFields,
          clarify: v.pipe(
            v.optional(F.string('Уточнение словами')),
            v.description('Уточнение словами; нет — не уточнял'),
          ),
        }),
      ),
    ),
    v.description('Выбранное; нет — отвечали словами или ответ сняли'),
  ),
  words: v.pipe(
    v.optional(F.string('Ответ словами')),
    v.description('Ответ словами; нет — выбирали или ответ сняли'),
  ),
  at: SaidDayField,
};

/** Сказанное на один вопрос — вместе с тем, о чём спросили. */
export const ToldVo = v.object({
  part: F.string('Код части'),
  question: F.string('Код вопроса'),
  text: F.string('Вопрос, как его видел отвечающий'),
  trait: traitOf(TextFields.line),
  ...AnsweredFields,
  previous: v.pipe(
    v.optional(v.array(v.object({ ...AnsweredFields, ...GoneFields }))),
    v.description('Что говорил прежде, по дням; нет — не правил'),
  ),
});

export type ToldAbout = v.InferOutput<typeof ToldVo>;

/** Что от ответа видно в закрытом круге. */
export type Shown = Pick<AnswerState, 'revisedAt' | 'erasedAt'> & {
  readonly said: SaidAt[];
  readonly previous?: PreviousAt[];
};

/** Черновик не раскрывается никогда, и стёртый тоже; пропуски — тоже. */
export function shownOf(
  { finished }: AskedSheet['asked'],
  answer: AnswerAr | undefined,
): Shown {
  if (!finished || !answer) return { said: [] };
  const { previous, revisedAt, erasedAt } = answer;
  return {
    said: answer.said.filter((at) => isAnswer(at.said)),
    ...(previous.length > 0 && { previous: [...previous] }),
    ...(revisedAt !== undefined && { revisedAt }),
    ...(erasedAt !== undefined && { erasedAt }),
  };
}

/** Сказанное и его день, если он не «Готово». */
const answerTo = (
  asks: Question,
  { said, at }: Pick<SaidAt, 'said' | 'at'>,
) => ({
  ...wordsOf(asks, said),
  ...(at !== undefined && { at }),
});

/** Выбранное — по порядку вариантов в вопросе. */
function wordsOf({ options = [] }: Question, said: Said) {
  if ('words' in said) return { words: said.words };
  if (!('options' in said)) return {};
  const { options: chosen, clarify = {} } = said;
  return {
    options: options
      .filter(({ code }) => chosen.includes(code))
      .map(({ clarify: _, ...option }) => ({
        ...option,
        ...(clarify[option.code] && { clarify: clarify[option.code] }),
      })),
  };
}

/**
 * Сказанное об этом человеке, по порядку листа; `self` — и то, что спрошенный
 * сказал о себе. У стёртого пусто: прежнее отдаёт круг.
 */
export function toldAbout(
  { sheet }: AskedSheet,
  { said, previous = [], erasedAt }: Shown,
  { personId, self }: { readonly personId: string; readonly self: boolean },
): ToldAbout[] {
  if (erasedAt !== undefined) return [];
  return sheet.parts.flatMap(({ code: part, about, questions }) => {
    if (about === 'occasion' || (about === 'self' && !self)) return [];
    const whom = about === 'people' ? { personId } : {};
    return questions.flatMap((asks) => {
      const { code: question, text, trait } = asks;
      const place: Place = { part, ...whom, question };
      const now = said.find((at) => isAt(at, place));
      const before = previous
        .filter((at) => isAt(at, place))
        .map((was) => ({ ...answerTo(asks, was), until: was.until }));
      if (!now && before.length === 0) return [];
      return [
        {
          ...{ part, question, text, trait },
          ...(now && answerTo(asks, now)),
          ...(before.length > 0 && { previous: before }),
        },
      ];
    });
  });
}
