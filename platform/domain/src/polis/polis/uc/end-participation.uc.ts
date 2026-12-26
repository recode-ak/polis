import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisFields, PolisInputFields, PolisState } from '../polis.state';

export const EndParticipationUcDef = UseCaseDef.define({
  name: 'endParticipation',
  label: 'Прекратить участие',
  description:
    'Заканчивает период участника с причиной; итог остаётся. Добавить снова можно, это новый период. Причина, день и автор видны всем и остаются в истории. Человека за вызовом нет — это может приложение, которое ведёт полис; автор записи — оно.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  rules: [PolisRules.rules.sentByOwner],
  input: actionInput({
    polisId: PolisState.entries.uuid,
    personId: PolisFields.personId,
    periodId: v.pipe(
      v.optional(PolisFields.periodId),
      v.description(
        'Какой период закончить: запоздавший повтор не тронет новый; нет — тот, что идёт',
      ),
    ),
    basis: PolisInputFields.basis,
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.CLOSED,
    PolisErrors.NOT_PARTICIPANT,
    PolisErrors.PERIOD_ENDED,
    PolisErrors.PERIOD_NOT_FOUND,
  ],
  emits: [PolisEvents.participationEnded],
});
