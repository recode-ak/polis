import { actionInput, PersonVo } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { PolisArDef } from '../polis.ar';
import { PolisFields, PolisState } from '../polis.state';

/** Открыто всем, и гостю: компания и её люди не скрываются. */
export const ListPolisesUcDef = UseCaseDef.define({
  name: 'listPolises',
  label: 'Список компаний',
  description:
    'Все компании в порядке регистрации: имя, день регистрации, руководитель, сколько членов с голосом и без.',
  type: 'query',
  aggregate: PolisArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  calls: [GetUsersByIdsUcDef],
  input: actionInput({}),
  output: v.array(
    v.object({
      polisId: PolisState.entries.uuid,
      name: PolisFields.name,
      since: F.timestamp('регистрации'),
      leader: PersonVo,
      withVoice: F.int('Сколько членов с голосом'),
      withoutVoice: F.int('Сколько членов без голоса'),
    }),
  ),
  errors: [],
});
