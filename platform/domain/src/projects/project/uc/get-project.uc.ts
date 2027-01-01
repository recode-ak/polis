import { actionInput, HappenedField } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '../../../polis/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { NestedGoalVo } from '../nested-goal';
import { PastStages } from '../past-stages';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectFields, ProjectState } from '../project.state';
import { ProjectSummaryFields } from '../project-summary';

/** Открыто всем, и гостю: ход проектов не скрывается. */
const GET_PROJECT = {
  name: 'getProject',
  label: 'Проект',
  description:
    'Проект сейчас: результат, кто ведёт, заказчик, срок, открыт или чем закончен и сколько раз переносили срок; рядом — счёт целей, стоящих прямо внутри, goals: сами они — в listNestedGoals. Выполненным его закрывает `acceptor`, а нет его — организатор полиса, который управляет делом: у проекта со своим полисом это `ownPolisId`, у цели — `polis`. Цель, стоящая внутри другой, — с `nested`: её ход, сдача и кто вправе принять — там. Процента готовности нет. Прошёл ли срок, решает клиент: день у каждого свой.',
  type: 'query',
  aggregate: ProjectArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({ projectId: ProjectState.entries.uuid }),
  output: v.object({
    ...ProjectSummaryFields,
    acceptorLeft: v.pipe(
      v.optional(F.boolean('Принимающий ушёл')),
      v.description(
        "Названный принимающий больше не организатор и не участник управляющего полиса: принять, вернуть и закрыть выполненным не может никто, пока организатор не назовёт другого или не снимет его. Есть и у закрытого дела, но менять там уже некого: смотри при `state: 'open'`. Нет — принимающий не назван",
      ),
    ),
    polis: v.pipe(
      v.object({
        polisId: ProjectState.entries.polisId,
        name: F.string('Имя компании'),
        kind: v.optional(GetPolisUcDef.output.entries.kind),
      }),
      v.description('Полис, внутри которого стоит дело'),
    ),
    result: ProjectFields.result,
    resultChangedAt: v.pipe(
      v.optional(F.timestamp('последней правки результата')),
      v.description(
        'Когда последний раз правили результат; нет — он тот же, что при заведении',
      ),
    ),
    since: F.timestamp('заведения проекта'),
    happened: HappenedField,
    nested: v.pipe(
      v.optional(NestedGoalVo),
      v.description(
        'Есть только у вложенной цели: те же сведения, что строкой в listNestedGoals; нет — верхняя',
      ),
    ),
  }),
  errors: [ProjectErrors.NOT_FOUND, PolisErrors.NOT_FOUND],
  visible: true,
} as const;

export const GetProjectUcDef = UseCaseDef.define({
  ...GET_PROJECT,
  output: v.object({ ...GET_PROJECT.output.entries, ...PastStages }),
  calls: [GetPolisUcDef, GetParticipantsUcDef, GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalGetProjectUcDef = UseCaseDef.define(GET_PROJECT);
