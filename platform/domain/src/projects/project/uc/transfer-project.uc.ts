import { actionInput } from '@polis/kernel';
import { F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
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
import { ProjectNoticeEvents } from '../project-notice.events';

/** Правила сверяют проект с новым полисом, право — с обоими. */
export const TransferProjectUcDef = UseCaseDef.define({
  name: 'transferProject',
  label: 'Передать цель',
  description:
    'Передаёт цель другому полису — компании, подразделению или проекту-полису. Проект со своим полисом не передаётся: он стоит там же, где полис; не передают и вложенную, и цель, внутри которой заводили другие. Передаёт организатор обоих полисов; закрытому полису не передать. Руководитель цели уже должен быть членом нового полиса, а нынешнее имя — свободно там. Открытых задач у цели нет: их раньше закрывают или убирают из неё, moveTask; закрытые остаются за прежним полисом. Принимающий, если он не организатор и не участник нового полиса, снимается той же записью: назвать другого — assignAcceptor. Сроки, руководитель, история и «Труд» остаются при ней, и место то же: из «Текущих» — в «Текущие» нового полиса; права дальше считаются по новому полису. По прежнему адресу «компания/проект» её больше не найти, имя там свободно. Откуда, куда, причина, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user'],
  visible: true,
  policy: ProjectPolicy.rules.canTransfer,
  rules: [
    ProjectRules.rules.noOwnPolis,
    ProjectRules.rules.goalTop,
    ProjectRules.rules.byPerson,
    ProjectRules.rules.sentByPolisOwner,
    // Раньше поправимых: иначе человека зря введут в тот полис.
    ProjectRules.rules.noGoalsInside,
    ProjectRules.rules.polisOpen,
    ProjectRules.rules.managerIsMember,
    ProjectRules.rules.nameFree,
    ProjectRules.rules.insideClosed,
  ],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    polisId: F.uuid('полиса, которому передают'),
    reason: ProjectInputFields.reason,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.BY_PERSON_ONLY,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.HAS_OWN_POLIS,
    ProjectErrors.INSIDE_GOAL,
    ProjectErrors.HAS_GOALS,
    PolisErrors.CLOSED,
    ProjectErrors.MANAGER_NOT_MEMBER,
    ProjectErrors.NAME_TAKEN,
    ProjectErrors.INSIDE_OPEN,
    ProjectErrors.CLOSED,
    ProjectErrors.NOTHING_CHANGED,
  ],
  emits: [ProjectEvents.changed, ProjectNoticeEvents.acceptorChanged],
  calls: [GetPolisUcDef, GetParticipantsUcDef],
});
