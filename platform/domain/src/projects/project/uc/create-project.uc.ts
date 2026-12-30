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
  CURRENT_IS_GOAL,
  onlyGoalIsCurrent,
  ProjectFields,
  ProjectInputFields,
  ProjectState,
} from '../project.state';

const CREATE_PROJECT = {
  name: 'createProject',
  label: 'Завести проект',
  description:
    'Заводит дело полиса: результат, кто ведёт, заказчик и срок. Назван руководитель (managerId) — это цель: ею управляют организаторы полиса, где она стоит. Назван свой полис (ownPolisId) — это проект: управляют им организаторы его полиса, ведёт руководитель полиса; полис заводят раньше — foundPolis, вид project, прямо внутри того же polisId. Нужно одно из двух; цели свой полис дают и потом, giveOwnPolis. Цель сразу в «Текущие» — current, перемещают её и потом, moveProject. Закрытый полис новых дел не берёт. Id можно дать свой: тогда повтор после обрыва ответит PROJECT_ID_TAKEN, а второго дела не появится. Дело завели раньше и теперь переносят — happened. Приложение, которое ведёт полис, может и само, без человека, но только с целью: автором в истории будет оно. Заказчика нет — проект для себя, срока нет — не назван. Всё видно всем и остаётся в истории: секретов и чужих тайн не писать, заказчика можно назвать и без имени — «частная клиника».',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canOrganize,
  rules: [
    ProjectRules.rules.idFree,
    ProjectRules.rules.byPerson,
    ProjectRules.rules.sentByPolisOwner,
    ProjectRules.rules.polisOwnerNamed,
    ProjectRules.rules.polisOpen,
    ProjectRules.rules.ownPolisHere,
    ProjectRules.rules.ownPolisIsProject,
    ProjectRules.rules.ownPolisFree,
    ProjectRules.rules.managerIsMember,
    ProjectRules.rules.nameFree,
  ],
  // Не `v.union`: при забытом поле он не назвал бы, какого.
  input: v.pipe(
    actionInput({
      projectId: v.pipe(
        v.optional(ProjectState.entries.uuid),
        v.description('Id нового проекта от приложения; нет — даст сервер'),
      ),
      polisId: ProjectState.entries.polisId,
      name: ProjectInputFields.name,
      result: ProjectInputFields.result,
      managerId: v.pipe(
        v.optional(ProjectFields.managerId),
        v.description('Кто ведёт цель; нет — назван ownPolisId'),
      ),
      ownPolisId: ProjectFields.ownPolisId,
      customer: ProjectInputFields.customer,
      due: ProjectFields.due,
      current: v.pipe(
        ProjectFields.current,
        v.description(
          'true — сразу в «Текущие», только цель; в «Дела» — поле не передавать',
        ),
      ),
      happened: v.optional(ImportedInput),
    }),
    v.check(
      ({ managerId, ownPolisId }) => !managerId !== !ownPolisId,
      'Нужно одно из двух: managerId — цель, её ведёт этот человек; ownPolisId — проект, его ведёт свой полис',
    ),
    v.check(
      ({ projectId, ownPolisId }) => !projectId || projectId !== ownPolisId,
      'projectId и ownPolisId — разные: у проекта и у его полиса своя история',
    ),
    v.check((said) => onlyGoalIsCurrent(said), CURRENT_IS_GOAL),
  ),
  output: v.object({ projectId: ProjectState.entries.uuid }),
  errors: [
    PolisErrors.NOT_FOUND,
    ProjectErrors.BY_PERSON_ONLY,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.OWNER_APP_ABSENT,
    ProjectErrors.ID_TAKEN,
    PolisErrors.CLOSED,
    ProjectErrors.OWN_POLIS_WRONG_PLACE,
    ProjectErrors.OWN_POLIS_WRONG_KIND,
    ProjectErrors.OWN_POLIS_BUSY,
    ProjectErrors.MANAGER_NOT_MEMBER,
    ProjectErrors.NAME_TAKEN,
  ],
  emits: [ProjectEvents.created],
} as const;

export const CreateProjectUcDef = UseCaseDef.define({
  ...CREATE_PROJECT,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalCreateProjectUcDef = UseCaseDef.define(CREATE_PROJECT);
