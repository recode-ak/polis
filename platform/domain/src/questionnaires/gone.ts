import { F } from 'dmg-core';
import * as v from 'valibot';

/** Прежняя редакция — у ответа и у своего слова одинаково: до какого дня и чем кончилась. */
export const GoneFields = {
  until: v.pipe(
    F.timestamp('правки или стирания'),
    v.description(
      'День, до которого слова действовали: правки или стирания. С какого: у своего слова — at; у ответа не хранится: первые слова — с finishedAt, следующие — с until предыдущей, а впервые ответил правкой или снял и ответил снова — день начала не виден',
    ),
  ),
  erased: v.pipe(
    v.optional(v.literal(true)),
    v.description('Стёрто; нет — исправлено'),
  ),
};
