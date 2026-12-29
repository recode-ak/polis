import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';
import { ListParsedWorkUcDef } from '../../artifacts/contract';

// Запись — разобранный кусок, каким его отдали «Артефакты»: поля, их смысл и
// метки берутся у соседа, а не описываются второй раз.
const { workId: _, ...parsed } = ListParsedWorkUcDef.output.item.entries;

/** Entity записи работы; номер записи — номер куска. */
export const WorkState = v.strictObject({
  ...BaseEntityFields,
  ...parsed,
  stage: v.pipe(
    v.optional(F.int('Номер стадии')),
    v.description(
      'Стадия проекта, у прежних записей; новым не ставится, и в ответах её нет',
    ),
  ),
  hiddenAt: v.pipe(
    v.optional(F.timestamp('скрытия')),
    v.description(
      'Когда автор скрыл запись: текста больше нет, время осталось. Нет — не скрыта',
    ),
  ),
  retimedAt: v.pipe(
    v.optional(F.timestamp('последней поправки времени')),
    v.description(
      'Когда поправили время уже записанной работы: нашлась следующая реплика сессии. Нет — не правили',
    ),
  ),
});

export type WorkState = v.InferOutput<typeof WorkState>;

/** Слова записи порознь — для чтений, которые отдают не все. */
export const WorkWords = parsed.text.pipe[0].wrapped.entries;
