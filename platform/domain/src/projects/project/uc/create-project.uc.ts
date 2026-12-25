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

const CREATE_PROJECT = {
  name: 'createProject',
  label: 'Завести проект',
  description:
    'Заводит проект компании: результат, кто ведёт, заказчик и срок. Заказчика нет — проект для себя, срока нет — не назван. Всё видно всем и остаётся в истории: секретов и чужих тайн не писать, заказчика можно назвать и без имени — «частная клиника».',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canOrganize,
  rules: [ProjectRules.rules.managerIsMember, ProjectRules.rules.nameFree],
  input: actionInput({
    polisId: ProjectState.entries.polisId,
    name: ProjectInputFields.name,
    result: ProjectInputFields.result,
    managerId: ProjectFields.managerId,
    customer: ProjectInputFields.customer,
    due: ProjectFields.due,
  }),
  output: v.object({ projectId: ProjectState.entries.uuid }),
  errors: [
    PolisErrors.NOT_FOUND,
    ProjectErrors.MANAGER_NOT_MEMBER,
    ProjectErrors.NAME_TAKEN,
  ],
  emits: [ProjectEvents.created],
} as const;

export const CreateProjectUcDef = UseCaseDef.define({
  ...CREATE_PROJECT,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalCreateProjectUcDef = UseCaseDef.define(CREATE_PROJECT);
