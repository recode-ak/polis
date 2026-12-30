import { F } from 'dmg-core';
import * as v from 'valibot';
import { RoundFields } from './round.state';

/** О ком и кто — в ответах правки и стирания; от журнала операций скрыто. */
export const TouchedFields = {
  roundId: RoundFields.roundId,
  polisId: RoundFields.polisId,
  about: v.pipe(
    F.sensitive(v.array(F.uuid('человека'))),
    v.description('О ком эти слова: им приложение и пишет'),
  ),
  authorIds: v.pipe(
    F.sensitive(v.array(F.uuid('автора'))),
    v.description(
      'Кто сказал; у слов без id автора — пусто. У своего слова — все, кто сказал об этом человеке',
    ),
  ),
};

export const ChangedField = F.boolean(
  'Изменилось ли что-то; false — так и было, сообщать не о чем',
);
