import { actionInput, LateOrImportedInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisFields, PolisInputFields, PolisState } from '../polis.state';

const ADD_PARTICIPANT = {
  name: 'addParticipant',
  label: 'Добавить участника',
  description:
    'Делает человека участником полиса: без голоса и прав организатора. Набор может быть и закрыт. Вернувшийся начинает новый период. Причина — по желанию. Человека за вызовом нет — это может приложение, которое ведёт полис, и только с причиной; автор записи — оно. Случилось раньше — happened; перенесённому, happened.imported, причина не нужна. Имя, день, автор и причина видны всем и остаются в истории. Сервис людей не ответил, а раньше polis этого человека не видел, — отказ SERVICE_UNAVAILABLE, где `service` — «user»: ничего не записано, повторить можно.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  rules: [
    PolisRules.rules.sentByOwner,
    PolisRules.rules.ownerNamed,
    PolisRules.rules.personKnown,
  ],
  input: actionInput({
    polisId: PolisState.entries.uuid,
    personId: PolisFields.personId,
    periodId: v.pipe(
      v.optional(PolisFields.periodId),
      v.description(
        'Id нового периода от приложения: повтор с ним второй записи не сделает; нет — даст polis',
      ),
    ),
    basis: v.optional(PolisInputFields.basis),
    happened: v.optional(LateOrImportedInput),
  }),
  output: v.object({ periodId: PolisFields.periodId }),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.OWNER_APP_ABSENT,
    PolisErrors.BASIS_REQUIRED,
    PolisErrors.CLOSED,
    PolisErrors.PERSON_UNKNOWN,
    PolisErrors.PERIOD_ID_TAKEN,
    PolisErrors.ALREADY_MEMBER,
    PolisErrors.ALREADY_PARTICIPANT,
    PolisErrors.PERIOD_DAY_EARLY,
  ],
  emits: [PolisEvents.participantAdded],
} as const;

export const AddParticipantUcDef = UseCaseDef.define({
  ...ADD_PARTICIPANT,
  calls: [GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalAddParticipantUcDef = UseCaseDef.define(ADD_PARTICIPANT);
