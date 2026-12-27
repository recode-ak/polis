import { actionInput, ImportedInput } from '@polis/kernel';
import { F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import {
  FoundingFields,
  PolisInputFields,
  PolisKind,
  PolisState,
} from '../polis.state';

/** Право — над родителем: заводит его организатор. */
const FOUND_POLIS = {
  name: 'foundPolis',
  label: 'Завести полис внутри',
  description:
    'Заводит полис внутри другого: проект — внутри любого, подразделение — внутри компании или подразделения, компанию — только внутри компании. Заводит организатор родителя; закрытый полис новых не берёт. Руководитель — кого назвали: он организатор и член с голосом; другие названные организаторы — тоже члены с голосом. Вызывающий сам собой в новый полис не входит, и прав в нём родитель не даёт: понадобятся — его организатор входит сам, enterPolis. Родитель потом не меняется, а вид — только из проекта и подразделения: changePolisKind. Можно сразу назвать приложение-хозяина — имя из listApps; не назвали — его нет, от родителя он не переходит. Id можно дать свой: тогда повтор после обрыва ответит POLIS_ID_TAKEN, а второго полиса не появится. Полис завели раньше и теперь переносят — happened, от хозяина родителя. Имена, описание, даты и основания видны всем и остаются в истории. Сервис людей не ответил, а раньше polis кого-то из названных не видел, — отказ SERVICE_UNAVAILABLE, где `service` — «user»: ничего не записано, повторить можно.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  rules: [
    PolisRules.rules.idFree,
    PolisRules.rules.sentByOwner,
    PolisRules.rules.ownerNamed,
    PolisRules.rules.parentOpen,
    PolisRules.rules.placeAllowed,
    PolisRules.rules.nameFree,
    PolisRules.rules.personKnown,
  ],
  input: actionInput({
    polisId: v.pipe(
      v.optional(PolisState.entries.uuid),
      v.description('Id нового полиса от приложения; нет — даст сервер'),
    ),
    parentId: F.uuid('полиса, внутри которого заводят'),
    kind: PolisKind,
    name: PolisInputFields.name,
    description: v.optional(PolisInputFields.description),
    ...FoundingFields,
    happened: v.optional(ImportedInput),
  }),
  output: v.object({ polisId: PolisState.entries.uuid }),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.OWNER_APP_ABSENT,
    PolisErrors.ID_TAKEN,
    PolisErrors.CLOSED,
    PolisErrors.PLACE_FORBIDDEN,
    PolisErrors.NAME_TAKEN,
    PolisErrors.PERSON_UNKNOWN,
  ],
  emits: [
    PolisEvents.registered,
    PolisEvents.described,
    PolisEvents.accepted,
    PolisEvents.organizerAdded,
  ],
} as const;

export const FoundPolisUcDef = UseCaseDef.define({
  ...FOUND_POLIS,
  calls: [GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalFoundPolisUcDef = UseCaseDef.define(FOUND_POLIS);
