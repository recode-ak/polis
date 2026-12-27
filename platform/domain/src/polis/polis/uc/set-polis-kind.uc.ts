import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisFields, PolisKind, PolisState } from '../polis.state';

/**
 * Внутренняя: вид меняют только вместе с делом, чей это полис. Право проверили
 * «Проекты»; кто переводит, в полисе может и не состоять.
 */
export const SetPolisKindUcDef = UseCaseDef.define({
  name: 'setPolisKind',
  label: 'Записать новый вид полиса',
  description:
    'Меняет вид полиса: проекту — на подразделение или компанию, подразделению — на проект или компанию. Место сверяет с родителем, содержимое — с тем, что стоит прямо внутри; люди, хозяин и всё, что внутри, не меняются. Автор записи — кто перевёл. Вид уже такой — успех без перемен: так повтор доводит начатое.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['system'],
  policy: allowAll,
  input: actionInput({
    polisId: PolisState.entries.uuid,
    kind: PolisKind,
    basis: PolisFields.basis,
  }),
  output: v.object({
    changed: F.boolean('Вид сменился сейчас; false — был уже таким'),
  }),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.CLOSED,
    PolisErrors.KIND_FINAL,
    PolisErrors.PLACE_FORBIDDEN,
    PolisErrors.INSIDE_FORBIDDEN,
  ],
  emits: [PolisEvents.kindChanged],
});
