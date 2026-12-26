import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectInputFields, ProjectState } from '../project.state';

const CANCEL_PROJECT = {
  name: 'cancelProject',
  label: 'Отменить проект',
  description:
    'Передумали или завели по ошибке: закрывает проект насовсем, сколько бы стадий ни приняли, — принятое остаётся видно. Начали и не закончили — stopProject; что выбрать, решает человек, система не сверяет. Отменённый в ответах остановлен, state: stopped, и помечен: closed.cancelled. Открыть снова нельзя: после закрытия исправляют только слова записей. Причина обязательна. Имя остаётся за проектом. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canOrganize,
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    reason: ProjectInputFields.reason,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.CLOSED,
  ],
  emits: [ProjectEvents.stopped],
} as const;

export const CancelProjectUcDef = UseCaseDef.define({
  ...CANCEL_PROJECT,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalCancelProjectUcDef = UseCaseDef.define(CANCEL_PROJECT);
