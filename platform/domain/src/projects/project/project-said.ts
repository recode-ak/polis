import { PersonVo, wordsVo } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import {
  AcceptanceBasis,
  DecisionFields,
  ReturnBasis,
  StageFields,
} from './project.state';

/* Сдача, приёмка и возврат вложенной цели в ответах. */

export const SubmissionVo = v.object({
  by: v.pipe(PersonVo, v.description('Кто сдал')),
  agent: v.pipe(
    v.optional(v.literal(true)),
    v.description('Сдал агент по поручению by; нет — человек сам'),
  ),
  at: F.timestamp('сдачи'),
  ready: wordsVo(StageFields.ready, 'Что готово'),
  where: wordsVo(StageFields.where, 'Где посмотреть'),
});

export const AcceptanceVo = v.object({
  by: v.pipe(PersonVo, v.description('Кто принял')),
  at: F.timestamp('приёмки'),
  words: wordsVo(StageFields.words, 'Слова приёмки'),
  basis: v.pipe(
    AcceptanceBasis,
    v.description(
      'Со слов заказчика или своими: так сказал принявший, система слов не проверяет',
    ),
  ),
  ...DecisionFields,
});

export const ReturnVo = v.object({
  times: F.int('Сколько раз возвращали'),
  by: v.pipe(PersonVo, v.description('Кто вернул')),
  at: F.timestamp('возврата'),
  words: wordsVo(StageFields.remark, 'Что доделать'),
  basis: ReturnBasis,
  ...DecisionFields,
});
