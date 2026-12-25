import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectPolicy } from '../project.policy';
import { ProjectState, StageFields, StageInputFields } from '../project.state';

export const MoveStageDueUcDef = UseCaseDef.define({
  name: 'moveStageDue',
  label: 'Перенести срок стадии',
  description:
    'Называет срок стадии, переносит или снимает его, пока она не сдана; прошедший день назвать можно. Причина обязательна. Впервые названный срок — не перенос; снять и назвать снова — два переноса. Первый срок остаётся виден рядом с нынешним, число переносов — в проекте. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода прежний.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  calls: [GetPolisUcDef],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    stage: StageFields.stage,
    due: StageFields.newDue,
    reason: StageInputFields.reason,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.CLOSED,
    ProjectErrors.STAGE_NOT_FOUND,
    ProjectErrors.STAGE_WRONG_STATE,
    ProjectErrors.NOTHING_CHANGED,
  ],
  emits: [],
});
