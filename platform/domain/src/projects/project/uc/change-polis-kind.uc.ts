import { actionInput, TextFields, TextLimits } from '@polis/kernel';
import { F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  GetPolisUcDef,
  PolisErrors,
  SetPolisKindUcDef,
} from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectRules } from '../project.rules';
import { ProjectInputFields, ProjectState } from '../project.state';
import { ProjectNoticeEvents } from '../project-notice.events';

const common = {
  polisId: F.uuid('полиса, который меняет вид'),
  basis: TextLimits.line(TextFields.line('Почему вид меняют')),
};

/** Меняется полис, но с ним закрывается или заводится его дело — поэтому операция здесь. */
const CHANGE_POLIS_KIND = {
  name: 'changePolisKind',
  label: 'Сменить вид полиса',
  description:
    'Полис оказался не тем, чем его завели: проект становится подразделением или компанией, подразделение — проектом или компанией; компания другой не становится, это насовсем. Id, люди, голоса, участники, набор, хозяин и всё, что внутри, и открытые задачи, остаются. Проект стал другим — его открытое дело закрывается: state: stopped, closed.became — новый вид, причина — basis; а полис работает дальше. Дела нет или оно закрыто — меняется только полис. Подразделение становится проектом — в делах родителя появляется новое дело с этим полисом, projectId в ответе: имя — нынешнее имя полиса, результат — result, ведёт руководитель полиса; срок и заказчика называют потом, changeProject. Прежнее дело этого полиса, закрытое сменой вида, остаётся закрытым и новому не мешает. Полис уже проект, а открытого дела у него нет — дело получит и он, вид при этом не меняется. Новый вид должен подходить месту и содержимому: внутри проекта стоит только проект, внутри подразделения компании не место. Меняет организатор обоих полисов — этого и того, в котором он прямо стоит: организатор родителя входит во внутренний сам, enterPolis. Что стоит само, вида не меняет. Кем стал, причина, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canChangeKind,
  rules: [
    ProjectRules.rules.byPerson,
    ProjectRules.rules.sentByPolisOwner,
    ProjectRules.rules.ownPolisFree,
    ProjectRules.rules.nameFree,
  ],
  // `v.variant`, а не `v.union`: забытое поле он называет. Вид — литералом в
  // каждой ветке: с `picklist` отказ не перечисляет, какие виды бывают.
  input: v.variant('kind', [
    actionInput({
      ...common,
      kind: v.pipe(
        v.literal('department'),
        v.description('Новый вид: подразделение'),
      ),
    }),
    actionInput({
      ...common,
      kind: v.pipe(v.literal('company'), v.description('Новый вид: компания')),
    }),
    actionInput({
      ...common,
      kind: v.pipe(v.literal('project'), v.description('Новый вид: проект')),
      result: ProjectInputFields.result,
    }),
  ]),
  output: v.object({
    projectId: v.pipe(
      v.optional(ProjectState.entries.uuid),
      v.description('Дело полиса, который стал проектом; нет — стал другим'),
    ),
  }),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.PARENT_ABSENT,
    ProjectErrors.BY_PERSON_ONLY,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.CLOSED,
    PolisErrors.KIND_SAME,
    PolisErrors.KIND_FINAL,
    PolisErrors.PLACE_FORBIDDEN,
    PolisErrors.INSIDE_FORBIDDEN,
    ProjectErrors.OWN_POLIS_BUSY,
    ProjectErrors.NAME_TAKEN,
  ],
  emits: [
    ProjectEvents.stopped,
    ProjectEvents.created,
    ProjectNoticeEvents.closed,
  ],
} as const;

export const ChangePolisKindUcDef = UseCaseDef.define({
  ...CHANGE_POLIS_KIND,
  calls: [GetPolisUcDef, SetPolisKindUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalChangePolisKindUcDef =
  UseCaseDef.define(CHANGE_POLIS_KIND);
