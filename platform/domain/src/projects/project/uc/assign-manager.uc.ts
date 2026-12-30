import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectRules } from '../project.rules';
import {
  ProjectFields,
  ProjectInputFields,
  ProjectState,
} from '../project.state';

const ASSIGN_MANAGER = {
  name: 'assignManager',
  label: 'Сменить руководителя цели',
  description:
    'Ставит цели другого руководителя: любого члена компании. У проекта со своим полисом руководителя меняют в самом полисе — changeLeader. Прежний, если он не организатор компании, менять цель больше не может, но виден в истории и свои слова исправит. Причина обязательна. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canOrganize,
  rules: [
    ProjectRules.rules.byPerson,
    ProjectRules.rules.sentByPolisOwner,
    ProjectRules.rules.noOwnPolis,
    ProjectRules.rules.managerIsMember,
  ],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    managerId: ProjectFields.managerId,
    reason: ProjectInputFields.reason,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.BY_PERSON_ONLY,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.HAS_OWN_POLIS,
    ProjectErrors.CLOSED,
    ProjectErrors.MANAGER_NOT_MEMBER,
    ProjectErrors.NOTHING_CHANGED,
  ],
  emits: [ProjectEvents.managerAssigned],
} as const;

export const AssignManagerUcDef = UseCaseDef.define({
  ...ASSIGN_MANAGER,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalAssignManagerUcDef = UseCaseDef.define(ASSIGN_MANAGER);
