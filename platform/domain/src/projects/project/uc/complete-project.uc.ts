import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectState } from '../project.state';

export const CompleteProjectUcDef = UseCaseDef.define({
  name: 'completeProject',
  label: 'Закрыть проект выполненным',
  description:
    'Закрывает проект насовсем, когда в плане есть стадии и приняты все; убранные и разделённые видны рядом. Открыть снова нельзя: после закрытия исправляют только слова записей. Имя остаётся за проектом, репозитории свободны. День и автор видны всем и остаются в истории.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user'],
  visible: true,
  policy: ProjectPolicy.rules.canLead,
  calls: [GetPolisUcDef],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.CLOSED,
    ProjectErrors.STAGES_NOT_ACCEPTED,
  ],
  emits: [ProjectEvents.completed],
});
