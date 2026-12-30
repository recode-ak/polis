import { actionInput, ImportedInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  ClosePolisUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectRules } from '../project.rules';
import { ProjectInputFields, ProjectState } from '../project.state';
import { ClosingOutput } from '../project-closing';
import { ProjectNoticeEvents } from '../project-notice.events';

const CANCEL_PROJECT = {
  name: 'cancelProject',
  label: 'Отменить проект',
  description:
    'Передумали или завели по ошибке: закрывает проект насовсем, что бы внутри ни приняли, — принятое остаётся видно. Начали и не закончили — stopProject; что выбрать, решает человек, система не сверяет. Отменённый в ответах остановлен, state: stopped, и помечен: closed.cancelled. Открытые вложенные цели, на любой глубине, закрываются вместе с ней, тем же исходом, днём и причиной; закрытые остаются как были. Сначала закрывают открытое внутри: у цели — задачи, и её, и вложенных; у проекта со своим полисом — и дела, и полисы. С проектом закрывается и его полис, а его члены становятся членами полиса, где проект стоит: у кого был голос — с голосом. Открыть снова нельзя: после закрытия исправляют только слова записей. Причина обязательна. Кончилось раньше и теперь переносят — happened: день тот же и у его полиса. Имя остаётся за проектом. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canOrganize,
  rules: [
    ProjectRules.rules.sentByOwnerOrAgent,
    ProjectRules.rules.agentInNested,
    ProjectRules.rules.polisOwnerNamed,
    ProjectRules.rules.insideClosed,
  ],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    reason: ProjectInputFields.reason,
    happened: v.optional(ImportedInput),
  }),
  output: ClosingOutput,
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.BY_PERSON_ONLY,
    PolisErrors.OWNER_APP_ABSENT,
    ProjectErrors.INSIDE_OPEN,
    ProjectErrors.CLOSED,
  ],
  emits: [
    ProjectEvents.stopped,
    ProjectNoticeEvents.closed,
    ProjectNoticeEvents.nestedClosed,
  ],
} as const;

export const CancelProjectUcDef = UseCaseDef.define({
  ...CANCEL_PROJECT,
  calls: [GetPolisUcDef, ClosePolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalCancelProjectUcDef = UseCaseDef.define(CANCEL_PROJECT);
