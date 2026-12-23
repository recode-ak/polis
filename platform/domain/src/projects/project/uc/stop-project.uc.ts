import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectFields, ProjectState } from '../project.state';

export const StopProjectUcDef = UseCaseDef.define({
  name: 'stopProject',
  label: 'Остановить проект',
  description:
    'Закрывает проект насовсем, сколько бы стадий ни приняли: принятое остаётся видно. Открыть снова нельзя: после закрытия исправляют только слова записей. Причина обязательна. Имя остаётся за проектом, репозитории свободны. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user'],
  visible: true,
  policy: ProjectPolicy.rules.canLead,
  calls: [GetPolisUcDef],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    reason: ProjectFields.reason,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.CLOSED,
  ],
  emits: [ProjectEvents.stopped],
});
