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

const CHANGE_PROJECT = {
  name: 'changeProject',
  label: 'Изменить проект',
  description:
    'Меняет имя, результат, заказчика или срок проекта; чего не назвать, то прежнее, null снимает заказчика (проект для себя) или срок. Переносишь или снимаешь срок — назови причину; назвать срок впервые и остальное можно и без неё, но не назвал — позже не добавить. Прежнее имя остаётся за проектом: другой его не возьмёт. Прежний заказчик остаётся в истории и у прежних приёмок, новый — у следующих, принятых с его слов. Первый срок, число переносов и день правки результата видны в проекте. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода прежний.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  rules: [ProjectRules.rules.sentByPolisOwner, ProjectRules.rules.nameFree],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    name: ProjectInputFields.newName,
    result: ProjectInputFields.newResult,
    customer: ProjectInputFields.newCustomer,
    due: ProjectFields.newDue,
    reason: ProjectInputFields.changeReason,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.CLOSED,
    ProjectErrors.NAME_TAKEN,
    ProjectErrors.NOTHING_CHANGED,
    ProjectErrors.REASON_REQUIRED,
  ],
  emits: [ProjectEvents.changed],
} as const;

export const ChangeProjectUcDef = UseCaseDef.define({
  ...CHANGE_PROJECT,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalChangeProjectUcDef = UseCaseDef.define(CHANGE_PROJECT);
