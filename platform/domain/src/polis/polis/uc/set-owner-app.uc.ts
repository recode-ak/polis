import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisInputFields, PolisState } from '../polis.state';

/** В договор для приложений не входит: хозяина ставит команда. */
export const SetOwnerAppUcDef = UseCaseDef.define({
  name: 'setOwnerApp',
  label: 'Назвать хозяина',
  description:
    'Называет приложение, которое ведёт полис, или меняет его на другое; имя — из listApps. Может любой организатор, причина обязательна. Прав хозяин не даёт и к вложенным полисам не переходит. Снять его совсем нельзя. Прежний хозяин, новый, причина, день и автор видны всем и остаются в истории.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  input: actionInput({
    polisId: PolisState.entries.uuid,
    ownerApp: PolisInputFields.ownerApp,
    basis: PolisInputFields.basis,
  }),
  output: v.object({}),
  errors: [PolisErrors.NOT_FOUND, PolisErrors.OWNER_APP_SAME],
  emits: [PolisEvents.ownerAppSet],
});
