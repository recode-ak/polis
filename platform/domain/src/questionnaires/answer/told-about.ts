import { TextFields } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import type { AskedSheet } from '../round/round.ar';
import { optionOf, type Question, traitOf } from '../round/round-sheet';
import type { SaidAt } from './answer.state';
import { isAnswer, type Said } from './said';

const { clarify: _, ...optionFields } = optionOf(TextFields.line).entries;

/** Сказанное на один вопрос — вместе с тем, о чём спросили. */
export const ToldVo = v.object({
  part: F.string('Код части'),
  question: F.string('Код вопроса'),
  text: F.string('Вопрос, как его видел отвечающий'),
  trait: traitOf(TextFields.line),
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
    v.description('Выбранное; нет — отвечали словами'),
  ),
  words: v.pipe(
    v.optional(F.string('Ответ словами')),
    v.description('Ответ словами; нет — выбирали'),
  ),
});

export type ToldAbout = v.InferOutput<typeof ToldVo>;

/** Что видно в закрытом круге: черновик и пропуски не раскрываются никогда. */
export const shownOf = (
  { finished }: AskedSheet['asked'],
  said: readonly SaidAt[] = [],
): SaidAt[] => (finished ? said.filter((at) => isAnswer(at.said)) : []);

/** Выбранное — по порядку вариантов в вопросе. */
function answerTo({ options = [] }: Question, said: Said) {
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

/** Сказанное об этом человеке; `self` — и то, что спрошенный сказал о себе. */
export function toldAbout(
  { asked, sheet }: AskedSheet,
  said: readonly SaidAt[] | undefined,
  { personId, self }: { readonly personId: string; readonly self: boolean },
): ToldAbout[] {
  return shownOf(asked, said).flatMap((at) => {
    const part = sheet.parts.find(({ code }) => code === at.part);
    const asks = part?.questions.find(({ code }) => code === at.question);
    const isAbout = part?.about === 'self' ? self : at.personId === personId;
    if (!asks || !isAbout) return [];
    const { text, trait } = asks;
    const { part: code, question } = at;
    return [{ part: code, question, text, trait, ...answerTo(asks, at.said) }];
  });
}
