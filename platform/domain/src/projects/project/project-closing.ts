import * as v from 'valibot';
import { ClosePolisUcDef } from '../../polis/contract';

/** Ответ трёх закрытий; у цели он пуст. */
export const ClosingOutput = v.object({
  moved: v.pipe(
    v.optional(ClosePolisUcDef.output.entries.moved),
    v.description(
      'Кто с закрытием своего полиса проекта стал членом полиса, где проект стоит, или получил в нём голос; нет — закрыли цель, полисов это не касается',
    ),
  ),
});
