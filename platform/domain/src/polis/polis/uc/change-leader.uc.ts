import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisFields, PolisInputFields, PolisState } from '../polis.state';

export const ChangeLeaderUcDef = UseCaseDef.define({
  name: 'changeLeader',
  label: 'Сменить руководителя',
  description:
    'Ставит руководителем компании другого организатора; может любой организатор, и сам руководитель, согласие прежнего не нужно. Действует сразу, прежний остаётся организатором. Причина обязательна: пояснение в несколько строк, документы — ссылками в нём; верна ли она, система не проверяет. Оба человека, причина, день и автор видны всем и остаются в истории.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  rules: [PolisRules.rules.sentByOwner],
  input: actionInput({
    polisId: PolisState.entries.uuid,
    personId: PolisFields.personId,
    basis: PolisInputFields.leaderBasis,
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.CLOSED,
    PolisErrors.LEADER_SAME,
    PolisErrors.ORGANIZER_ABSENT,
  ],
  emits: [PolisEvents.leaderChanged],
});
