import { actionInput, ImportedInput } from '@polis/kernel';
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
  StageInputFields,
} from '../project.state';

const ADD_GOAL = {
  name: 'addGoal',
  label: 'Завести цель внутри цели',
  description:
    'Заводит вложенную цель: что будет готово и, если названо, как это проверить. Встаёт последней или перед названной соседней; потом не переставить. Руководителя не назвали — ведёт руководитель внешней. Своего заказчика у вложенной нет: он у верхней. Глубина любая. Внутри цели либо стадии, либо вложенные цели; в закрытую, в сданную и в проект со своим полисом цель не кладут. Имя свободно среди соседних. Id можно дать свой: тогда повтор после обрыва ответит PROJECT_ID_TAKEN, что бы за это время ни стало с внешней, а второй цели не появится. Завели раньше и теперь переносят — happened. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  rules: [
    // Первым: повтор узнают по нему, даже если внешнюю уже сдали или закрыли.
    ProjectRules.rules.idFree,
    ProjectRules.rules.sentByPolisOwner,
    ProjectRules.rules.polisOwnerNamed,
    ProjectRules.rules.polisOpen,
    ProjectRules.rules.noOwnPolis,
    ProjectRules.rules.outerOpen,
    ProjectRules.rules.outerNotSubmitted,
    ProjectRules.rules.onePlan,
    ProjectRules.rules.neighbourHere,
    ProjectRules.rules.managerIsMember,
    ProjectRules.rules.nameFree,
  ],
  input: actionInput({
    goalId: v.pipe(
      ProjectState.entries.uuid,
      v.description('Внешняя цель: внутри неё заводят эту'),
    ),
    projectId: v.pipe(
      v.optional(ProjectState.entries.uuid),
      v.description('Id новой цели от приложения; нет — даст сервер'),
    ),
    name: ProjectInputFields.name,
    result: ProjectInputFields.result,
    check: v.pipe(
      v.optional(StageInputFields.check),
      v.description('Как проверить, что готово; нет — не сказано'),
    ),
    managerId: v.pipe(
      v.optional(ProjectFields.managerId),
      v.description('Кто ведёт; нет — руководитель внешней'),
    ),
    due: ProjectFields.due,
    before: v.pipe(
      v.optional(ProjectState.entries.uuid),
      v.description('Перед какой соседней поставить; нет — последней'),
    ),
    happened: v.optional(ImportedInput),
  }),
  output: v.object({ projectId: ProjectState.entries.uuid }),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.ID_TAKEN,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.OWNER_APP_ABSENT,
    PolisErrors.CLOSED,
    ProjectErrors.HAS_OWN_POLIS,
    ProjectErrors.CLOSED,
    ProjectErrors.GOAL_WRONG_STATE,
    ProjectErrors.PLAN_BUSY,
    ProjectErrors.MANAGER_NOT_MEMBER,
    ProjectErrors.NAME_TAKEN,
  ],
  emits: [ProjectEvents.created],
} as const;

export const AddGoalUcDef = UseCaseDef.define({
  ...ADD_GOAL,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalAddGoalUcDef = UseCaseDef.define(ADD_GOAL);
