import { F } from 'dmg-core';
import * as v from 'valibot';

/** Прежняя редакция — у ответа и у своего слова одинаково: до какого дня и чем кончилась. */
export const GoneFields = {
  until: v.pipe(
    F.timestamp('правки или стирания'),
    v.description(
      'День, до которого слова действовали: правки или стирания. С какого — at; у ответа его может не быть: тогда с finishedAt',
    ),
  ),
  erased: v.pipe(
    v.optional(v.literal(true)),
    v.description('Стёрто; нет — исправлено'),
  ),
};
