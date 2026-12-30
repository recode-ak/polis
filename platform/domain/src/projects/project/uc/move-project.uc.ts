import { actionInput } from '@polis/kernel';
import { F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectRules } from '../project.rules';
import { ProjectState } from '../project.state';

const MOVE_PROJECT = {
  name: 'moveProject',
  label: 'Переместить цель',
  description:
    'Перемещает открытую цель в «Текущие» её полиса или обратно в «Дела». Перемещает любой организатор полиса, где она стоит. Задачи, люди и сроки прежние, причины не нужно: откуда и куда — в истории. Она уже там — PROJECT_NOTHING_CHANGED. У проекта со своим полисом места нет: он всегда в «Делах»; нет и у вложенной цели: она там же, где верхняя. В другой полис цель передают — transferProject, место при этом сохраняется.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canOrganize,
  rules: [
    ProjectRules.rules.noOwnPolis,
    ProjectRules.rules.goalTop,
    ProjectRules.rules.byPerson,
    ProjectRules.rules.sentByPolisOwner,
  ],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    current: v.pipe(
      F.boolean('Место цели'),
      v.description('Куда: да — в «Текущие», нет — в «Дела»'),
    ),
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.HAS_OWN_POLIS,
    ProjectErrors.INSIDE_GOAL,
    ProjectErrors.BY_PERSON_ONLY,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.CLOSED,
    ProjectErrors.NOTHING_CHANGED,
  ],
  emits: [ProjectEvents.changed],
} as const;

export const MoveProjectUcDef = UseCaseDef.define({
  ...MOVE_PROJECT,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalMoveProjectUcDef = UseCaseDef.define(MOVE_PROJECT);
