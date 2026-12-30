import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectRules } from '../project.rules';
import { ProjectInputFields, ProjectState } from '../project.state';
import { ProjectNoticeEvents } from '../project-notice.events';

const ASSIGN_ACCEPTOR = {
  name: 'assignAcceptor',
  label: 'Назвать, сменить или снять принимающего',
  description:
    'Называет, кто закрывает дело выполненным, а у вложенной цели — принимает и возвращает: организатора или нынешнего участника полиса, который управляет делом. Пока он назван, никто другой, и организатор, этого не может. Ушёл из полиса — принимать некому, пока не назовут другого или не снимут; вернулся — снова вправе. Сняли — закрывает любой организатор, а вложенную принимает принимающий внешней, не назван и там — руководитель внешней. Принятое прежним остаётся за ним. Причина обязательна всегда. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canOrganize,
  rules: [
    ProjectRules.rules.byPerson,
    ProjectRules.rules.sentByPolisOwner,
    ProjectRules.rules.acceptorIsHere,
  ],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    acceptorId: ProjectEvents.acceptorAssigned.payload.entries.acceptorId,
    reason: ProjectInputFields.reason,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.BY_PERSON_ONLY,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.ACCEPTOR_NOT_IN_POLIS,
    ProjectErrors.CLOSED,
    ProjectErrors.NOTHING_CHANGED,
  ],
  emits: [ProjectEvents.acceptorAssigned, ProjectNoticeEvents.acceptorChanged],
} as const;

export const AssignAcceptorUcDef = UseCaseDef.define({
  ...ASSIGN_ACCEPTOR,
  calls: [GetPolisUcDef, GetParticipantsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalAssignAcceptorUcDef = UseCaseDef.define(ASSIGN_ACCEPTOR);
