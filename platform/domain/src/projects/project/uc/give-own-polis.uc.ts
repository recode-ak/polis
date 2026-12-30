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

/** Право и хозяин — у полиса, где стоит цель: он управляет ею до этого дня. */
const GIVE_OWN_POLIS = {
  name: 'giveOwnPolis',
  label: 'Дать цели свой полис',
  description:
    'Цель выросла и становится проектом: дальше управляют ею организаторы названного полиса, а ведёт его руководитель. Даёт организатор полиса, где цель стоит; полис заводят раньше — foundPolis, вид project, прямо внутри того же полиса, — и дела у него ещё нет. Открытых задач у цели нет: их раньше закрывают или убирают из неё, moveTask; нет и открытых вложенных, а закрытые остаются при ней прошлым. Самой вложенной свой полис не дать. Id, сроки, история и «Труд» остаются при деле. Прежний руководитель и организаторы, если в новом полисе их нет, больше дела не меняют. Принимающий, если он не организатор и не участник нового полиса, снимается той же записью: назвать другого — assignAcceptor. Цель стояла в «Текущих» — из них уходит, и это в той же записи. Обратно целью проект не станет. Какой полис, причина, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canOrganize,
  // `noOwnPolis` первым: повтор должен услышать «уже проект».
  rules: [
    ProjectRules.rules.noOwnPolis,
    ProjectRules.rules.goalTop,
    ProjectRules.rules.byPerson,
    ProjectRules.rules.sentByPolisOwner,
    ProjectRules.rules.ownPolisHere,
    ProjectRules.rules.ownPolisIsProject,
    ProjectRules.rules.ownPolisFree,
    ProjectRules.rules.insideClosed,
  ],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    ownPolisId: F.uuid('полиса, который станет своим у этого дела'),
    reason: ProjectInputFields.reason,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.HAS_OWN_POLIS,
    ProjectErrors.INSIDE_GOAL,
    ProjectErrors.BY_PERSON_ONLY,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.OWN_POLIS_WRONG_PLACE,
    ProjectErrors.OWN_POLIS_WRONG_KIND,
    ProjectErrors.OWN_POLIS_BUSY,
    ProjectErrors.INSIDE_OPEN,
    ProjectErrors.CLOSED,
  ],
  emits: [ProjectEvents.ownPolisGiven, ProjectNoticeEvents.acceptorChanged],
} as const;

export const GiveOwnPolisUcDef = UseCaseDef.define({
  ...GIVE_OWN_POLIS,
  calls: [GetPolisUcDef, GetParticipantsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalGiveOwnPolisUcDef = UseCaseDef.define(GIVE_OWN_POLIS);
