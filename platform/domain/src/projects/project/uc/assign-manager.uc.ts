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
  label: 'Сменить руководителя проекта',
  description:
    'Ставит проекту другого руководителя: любого члена компании. Прежний, если он не организатор компании, менять проект больше не может, но виден в истории и свои слова исправит. Причина обязательна. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canOrganize,
  rules: [ProjectRules.rules.managerIsMember],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    managerId: ProjectFields.managerId,
    reason: ProjectInputFields.reason,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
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
