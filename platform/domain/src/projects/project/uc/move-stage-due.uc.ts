import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectRules } from '../project.rules';
import { ProjectState, StageFields, StageInputFields } from '../project.state';

const MOVE_STAGE_DUE = {
  name: 'moveStageDue',
  label: 'Перенести срок стадии',
  description:
    'Называет срок стадии, переносит или снимает его, пока она не сдана; прошедший день назвать можно. Переносишь или снимаешь срок — назови причину; назвать впервые можно и без неё, но не назвал — позже не добавить. Впервые названный срок — не перенос; снять и назвать снова — два переноса. Первый срок остаётся виден рядом с нынешним, число переносов — в проекте. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода прежний.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  rules: [ProjectRules.rules.sentByPolisOwner],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    stage: StageFields.stage,
    due: StageFields.newDue,
    reason: StageInputFields.dueReason,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.CLOSED,
    ProjectErrors.STAGE_NOT_FOUND,
    ProjectErrors.STAGE_WRONG_STATE,
    ProjectErrors.NOTHING_CHANGED,
    ProjectErrors.REASON_REQUIRED,
  ],
  emits: [ProjectEvents.stageDueMoved],
} as const;

export const MoveStageDueUcDef = UseCaseDef.define({
  ...MOVE_STAGE_DUE,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalMoveStageDueUcDef = UseCaseDef.define(MOVE_STAGE_DUE);
