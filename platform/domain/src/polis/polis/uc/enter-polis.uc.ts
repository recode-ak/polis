import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisInputFields, PolisState } from '../polis.state';

export const EnterPolisUcDef = UseCaseDef.define({
  name: 'enterPolis',
  label: 'Войти из родителя',
  description:
    'Организатор полиса, внутри которого стоит этот, входит в него сам и становится обычным организатором с голосом: сменит пропавшего руководителя, закроет проект. Входит только за себя и только на уровень ниже. Был участником — участие закончено; был членом — остаётся с прежнего дня. Закрытый полис вход принимает: там останется назвать итоги. Кто, из какого родителя и почему вошёл, видно всем и остаётся в истории, и когда он выйдет.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canEnter,
  rules: [PolisRules.rules.sentByOwner],
  input: actionInput({
    polisId: PolisState.entries.uuid,
    basis: PolisInputFields.basis,
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.PARENT_ABSENT,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.ORGANIZER_ALREADY,
  ],
  emits: [PolisEvents.entered],
});
