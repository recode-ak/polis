import { F } from 'dmg-core';
import * as v from 'valibot';

/*
 * Поля прежних стадий в ответах сервиса: всегда пусты. Клиенты прежних тегов
 * без них ответа не прочтут, а в договоре для приложений их уже нет. Уйдут
 * все разом — D-DEBT-16.
 */

const none = (label: string) =>
  v.pipe(
    v.array(v.object({})),
    v.description(`${label}: всегда пусто, для прежних тегов`),
  );

const zero = F.int('Всегда 0');

/** У дела в списке. */
export const PastProgress = {
  progress: v.pipe(
    v.object({
      ...{ accepted: zero, total: zero, submitted: zero, started: zero },
      ...{ addedAfterStart: zero, removed: zero, split: zero, dueMoves: zero },
    }),
    v.description('Счёт прежних стадий: одни нули, для прежних тегов'),
  ),
};

/** У самого дела. */
export const PastStages = {
  ...PastProgress,
  stages: none('Прежние стадии'),
  dropped: none('Ушедшие прежние стадии'),
};

/** Чем их отвечает сервис: дело в списке. */
export const NO_PROGRESS = {
  progress: {
    ...{ accepted: 0, total: 0, submitted: 0, started: 0 },
    ...{ addedAfterStart: 0, removed: 0, split: 0, dueMoves: 0 },
  },
};

/** И само дело. */
export const NO_STAGES = { ...NO_PROGRESS, stages: [], dropped: [] };
