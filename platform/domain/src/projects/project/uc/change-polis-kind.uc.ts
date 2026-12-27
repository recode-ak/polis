import { actionInput, TextFields, TextLimits } from '@polis/kernel';
import { F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  GetPolisUcDef,
  PolisErrors,
  SetPolisKindUcDef,
} from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectRules } from '../project.rules';

/** Меняется полис, но с ним закрывается его дело — поэтому операция здесь. */
const CHANGE_POLIS_KIND = {
  name: 'changePolisKind',
  label: 'Сменить вид полиса',
  description:
    'Полис оказался не тем, чем его завели: проект становится подразделением или компанией, подразделение — компанией; обратно нельзя, и компания другой не становится. Id, люди, голоса, участники, набор, хозяин и всё, что внутри, остаются. Открытое дело, чей это свой полис, закрывается: state: stopped, closed.became — новый вид, причина — basis; стадии остаются как были, а полис работает дальше. Дела нет или оно закрыто — меняется только полис. Новый вид должен подходить месту: внутри проекта стоит только проект, внутри подразделения компании не место. Меняет организатор обоих полисов — этого и того, в котором он прямо стоит: организатор родителя входит во внутренний сам, enterPolis. Что стоит само, вида не меняет. Кем стал, причина, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canChangeKind,
  rules: [ProjectRules.rules.sentByPolisOwner],
  input: actionInput({
    polisId: F.uuid('полиса, который меняет вид'),
    kind: SetPolisKindUcDef.input.entries.kind,
    basis: TextLimits.line(TextFields.line('Почему вид меняют')),
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.PARENT_ABSENT,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.CLOSED,
    PolisErrors.KIND_SAME,
    PolisErrors.KIND_FINAL,
    PolisErrors.PLACE_FORBIDDEN,
  ],
  emits: [ProjectEvents.stopped],
} as const;

export const ChangePolisKindUcDef = UseCaseDef.define({
  ...CHANGE_POLIS_KIND,
  calls: [GetPolisUcDef, SetPolisKindUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalChangePolisKindUcDef =
  UseCaseDef.define(CHANGE_POLIS_KIND);
