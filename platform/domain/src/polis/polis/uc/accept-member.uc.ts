import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisFields, PolisInputFields, PolisState } from '../polis.state';

const ACCEPT_MEMBER = {
  name: 'acceptMember',
  label: 'Принять человека',
  description:
    'Принимает человека в компанию, сразу с голосом или без него; основание говорит, за что. Был участником — период закончен с пометкой, отдельной записи об уходе нет. Имя, день, автор и основание видны всем и остаются в истории, даже когда человек уйдёт. Сервис людей не ответил, а раньше polis этого человека не видел, — отказ SERVICE_UNAVAILABLE, где `service` — «user»: не принят, ничего не записано, повторить можно.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  rules: [PolisRules.rules.sentByOwner, PolisRules.rules.personKnown],
  input: actionInput({
    polisId: PolisState.entries.uuid,
    personId: PolisFields.personId,
    voice: PolisFields.voice,
    basis: PolisInputFields.basis,
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.CLOSED,
    PolisErrors.PERSON_UNKNOWN,
    PolisErrors.ALREADY_MEMBER,
  ],
  emits: [PolisEvents.accepted],
} as const;

export const AcceptMemberUcDef = UseCaseDef.define({
  ...ACCEPT_MEMBER,
  calls: [GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalAcceptMemberUcDef = UseCaseDef.define(ACCEPT_MEMBER);
