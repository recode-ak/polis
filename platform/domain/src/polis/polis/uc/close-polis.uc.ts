import { actionInput, LateOrImportedInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisFields, PolisState } from '../polis.state';

/**
 * Внутренняя: полис закрывают только вслед за его проектом. Право на закрытие
 * проверили «Проекты»; закрывший в полисе может и не состоять.
 */
export const ClosePolisUcDef = UseCaseDef.define({
  name: 'closePolis',
  label: 'Закрыть полис вслед за проектом',
  description:
    'Закрывает полис вместе с набором, а его членов переводит в родителя: у кого голос — членами с голосом, остальных — членами; организаторами там не становятся, участники не переходят, никто роли не теряет. Автор записей — кто закрыл проект. Уже закрыт — успех без перемен: так повтор доводит начатое.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['system'],
  policy: allowAll,
  input: actionInput({
    polisId: PolisState.entries.uuid,
    basis: PolisFields.basis,
    happened: v.optional(LateOrImportedInput),
  }),
  output: v.object({
    moved: v.pipe(
      v.array(
        v.object({
          personId: PolisFields.personId,
          voice: v.pipe(v.boolean(), v.description('Теперь с голосом')),
        }),
      ),
      v.description(
        'Кто этим закрытием стал членом родителя или получил в нём голос; кому не прибавилось, того нет',
      ),
    ),
  }),
  errors: [PolisErrors.NOT_FOUND],
  emits: [PolisEvents.closed, PolisEvents.moved],
});
