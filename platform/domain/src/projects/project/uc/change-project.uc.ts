import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectPolicy } from '../project.policy';
import { ProjectRules } from '../project.rules';
import {
  ProjectFields,
  ProjectInputFields,
  ProjectState,
} from '../project.state';

export const ChangeProjectUcDef = UseCaseDef.define({
  name: 'changeProject',
  label: 'Изменить проект',
  description:
    'Меняет имя, результат, заказчика или срок проекта; чего не назвать, то прежнее, null снимает заказчика (проект для себя) или срок. Причина обязательна. Прежнее имя остаётся за проектом: другой его не возьмёт. Прежний заказчик остаётся в истории и у прежних приёмок, новый — у следующих, принятых с его слов. Первый срок, число переносов и день правки результата видны в проекте. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода прежний.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user'],
  visible: true,
  policy: ProjectPolicy.rules.canLead,
  rules: [ProjectRules.rules.nameFree],
  calls: [GetPolisUcDef],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    name: ProjectInputFields.newName,
    result: ProjectInputFields.newResult,
    customer: ProjectInputFields.newCustomer,
    due: ProjectFields.newDue,
    reason: ProjectInputFields.reason,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.CLOSED,
    ProjectErrors.NAME_TAKEN,
    ProjectErrors.NOTHING_CHANGED,
  ],
  emits: [],
});
