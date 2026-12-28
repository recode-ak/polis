import { actionInput, ImportedInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  ClosePolisUcDef,
  GetParticipantsUcDef,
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

const COMPLETE_PROJECT = {
  name: 'completeProject',
  label: 'Закрыть проект выполненным',
  description:
    'Закрывает проект насовсем, когда приняты все стадии плана; убранные и разделённые видны рядом. Стадий в плане нет и внутри не принято и не сделано ни одной цели — нужны слова, что приняли, words; есть — слова по желанию. Не назвал их сразу — позже не добавить. Кончилось раньше и теперь переносят — happened: день тот же и у его полиса. Назван принимающий — закрывает только он, не назван — организатор. Приложение, которое ведёт полис, может и само, без человека, но только с целью: автором в истории будет оно. Вложенную цель человек так не закрывает — её принимают, acceptGoal; приложение, которое ведёт полис, может и её. Сначала закрывают всё, что внутри: у цели — её задачи и вложенные цели, у проекта со своим полисом — и дела, и полисы. С проектом закрывается и его полис, а его члены становятся членами полиса, где проект стоит: у кого был голос — с голосом. Открыть снова нельзя: после закрытия исправляют только слова записей. Имя остаётся за проектом. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canAccept,
  rules: [
    ProjectRules.rules.sentByPolisOwner,
    ProjectRules.rules.polisOwnerNamed,
    ProjectRules.rules.onlyAccepted,
    ProjectRules.rules.insideClosed,
  ],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    words: v.pipe(
      v.optional(ProjectInputFields.words),
      v.description(
        'Что приняли; нет — не назвали: так нельзя, если нет ни стадий, ни сделанного внутри',
      ),
    ),
    happened: v.optional(ImportedInput),
  }),
  output: ClosingOutput,
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.OWNER_APP_ABSENT,
    ProjectErrors.INSIDE_GOAL,
    ProjectErrors.INSIDE_OPEN,
    ProjectErrors.CLOSED,
    ProjectErrors.STAGES_NOT_ACCEPTED,
  ],
  emits: [
    ProjectEvents.completed,
    ProjectNoticeEvents.closed,
    ProjectNoticeEvents.nestedClosed,
  ],
} as const;

export const CompleteProjectUcDef = UseCaseDef.define({
  ...COMPLETE_PROJECT,
  calls: [GetPolisUcDef, GetParticipantsUcDef, ClosePolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalCompleteProjectUcDef = UseCaseDef.define(COMPLETE_PROJECT);
