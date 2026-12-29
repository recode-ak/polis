import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { TrapArDef } from '../trap.ar';
import { FoundTrapVo, TrapSaid } from '../trap.state';

/** Открыто всем, и гостю, как и остальные чтения. */
export const FindTrapsUcDef = UseCaseDef.define({
  name: 'findTraps',
  label: 'Найти ловушку',
  description:
    'Ищет действующие ловушки по дословному тексту ошибки: слова сравниваются с заголовком и симптомами, вывод в несколько строк — по лучшей строке. Ближайшая первой, до пяти; решение — сразу. С sure — только почти наверняка, до двух: так подсказывают агенту, который не спрашивал. Пусто — ничего похожего. Сам запрос не хранится.',
  type: 'query',
  aggregate: TrapArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: actionInput({
    text: TrapSaid.output,
    sure: v.pipe(
      v.optional(v.literal(true)),
      v.description(
        'Только почти наверняка: строка ошибки схожа с симптомом; нет — обычный поиск',
      ),
    ),
  }),
  output: v.array(FoundTrapVo),
  errors: [],
});
