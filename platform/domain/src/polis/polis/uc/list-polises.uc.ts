import { actionInput, PersonVo } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { PolisArDef } from '../polis.ar';
import {
  EnrollmentOpen,
  OwnerAppText,
  PolisClosed,
  PolisFields,
  PolisKindText,
  PolisState,
} from '../polis.state';

const POLIS_ROW = v.object({
  polisId: PolisState.entries.uuid,
  name: PolisFields.name,
  kind: PolisKindText,
  parentId: v.pipe(
    v.optional(F.uuid('полиса, внутри которого стоит')),
    v.description('Внутри кого стоит; нет — стоит сам'),
  ),
  ownerApp: OwnerAppText,
  enrollmentOpen: EnrollmentOpen,
  closed: PolisClosed,
  since: F.timestamp('регистрации'),
  leader: PersonVo,
  withVoice: F.int('Сколько членов с голосом'),
  withoutVoice: F.int('Сколько членов без голоса'),
});

/** Открыто всем, и гостю: компания и её люди не скрываются. */
const LIST_POLISES = {
  name: 'listPolises',
  label: 'Список полисов',
  description:
    'Все компании, проекты-полисы и подразделения в порядке заведения: имя, вид, внутри кого стоит, день заведения, руководитель, приложение-хозяин, сколько своих членов с голосом и без — людей вложенных и участников в счёте нет, — открыт ли набор, закрыт ли полис. Закрытые — в том же списке.',
  type: 'query',
  aggregate: PolisArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({}),
  output: v.array(POLIS_ROW),
  errors: [],
  visible: true,
} as const;

export const ListPolisesUcDef = UseCaseDef.define({
  ...LIST_POLISES,
  output: v.array(
    v.object({
      ...POLIS_ROW.entries,
      formerNames: v.pipe(
        v.optional(PolisState.entries.formerNames),
        v.description('Прежние имена; нет — имени не меняли'),
      ),
    }),
  ),
  calls: [GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей и прежних имён он не знает. */
export const ExternalListPolisesUcDef = UseCaseDef.define(LIST_POLISES);
