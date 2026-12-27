import { actionInput, LateOrImportedInput } from '@polis/kernel';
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
    'Заканчивает период участника с причиной; итог остаётся. Добавить снова можно, это новый период. Причина, день и автор видны всем и остаются в истории. Человека за вызовом нет — это может приложение, которое ведёт полис; автор записи — оно. Случилось раньше — happened; перенесённому, happened.imported, причина не нужна.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  rules: [PolisRules.rules.sentByOwner, PolisRules.rules.ownerNamed],
  input: v.pipe(
    actionInput({
      polisId: PolisState.entries.uuid,
      personId: PolisFields.personId,
      periodId: v.pipe(
        v.optional(PolisFields.periodId),
        v.description(
          'Какой период закончить: запоздавший повтор не тронет новый; нет — тот, что идёт',
        ),
      ),
      basis: v.pipe(
        v.optional(PolisInputFields.basis),
        v.description('Причина; не назвать её можно только у перенесённого'),
      ),
      happened: v.optional(LateOrImportedInput),
    }),
    v.forward(
      v.check(
        ({ basis, happened }) => basis !== undefined || !!happened?.imported,
        'Поле не заполнено',
      ),
      ['basis'],
    ),
  ),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.OWNER_APP_ABSENT,
    PolisErrors.CLOSED,
    PolisErrors.NOT_PARTICIPANT,
    PolisErrors.PERIOD_ENDED,
    PolisErrors.PERIOD_NOT_FOUND,
    PolisErrors.PERIOD_DAY_EARLY,
  ],
  emits: [PolisEvents.participationEnded],
});
