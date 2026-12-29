import { actionInput, HappenedField } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ProjectArDef } from '../project.ar';
import { ProjectFields, ProjectState } from '../project.state';
import { GoalCountVo } from '../project-summary';

const moment = (label: string, about: string) =>
  v.pipe(
    v.optional(v.object({ at: F.timestamp(label), happened: HappenedField })),
    v.description(about),
  );

/** Для «Отчётности» и «Труда»: чьё дело сейчас, что оно обещало, сколько вложенных целей принято и закрыто ли оно. */
export const ListDealsUcDef = UseCaseDef.define({
  name: 'listDeals',
  label: 'Дела под управлением',
  description:
    'Дела с их нынешним именем, обещанным результатом и управляющим полисом. Полиса, polisId, — все, которыми управляет он: открытые, закрытые и закрытые сменой его вида; проекты со своим полисом, стоящие в нём, — не его. Незнакомых дел и полиса в ответе просто нет.',
  type: 'query',
  aggregate: ProjectArDef,
  callers: ['system'],
  policy: allowAll,
  input: v.pipe(
    actionInput({
      polisId: v.pipe(
        v.optional(ProjectState.entries.polisId),
        v.description(
          'Дела, которыми управляет этот полис; нет — названы polisIds или projectIds',
        ),
      ),
      polisIds: v.pipe(
        v.optional(v.array(ProjectState.entries.polisId)),
        v.description(
          'Дела, которыми управляют эти полисы; нет — названы polisId или projectIds',
        ),
      ),
      projectIds: v.pipe(
        v.optional(v.array(ProjectState.entries.uuid)),
        v.description('Эти дела; нет — названы polisId или polisIds'),
      ),
    }),
    v.check(
      ({ polisId, polisIds, projectIds }) =>
        [polisId, polisIds, projectIds].filter(Boolean).length === 1,
      'Нужно одно из трёх: polisId, polisIds или projectIds',
    ),
  ),
  output: v.array(
    v.object({
      projectId: ProjectState.entries.uuid,
      name: ProjectFields.name,
      result: v.pipe(
        v.optional(ProjectFields.result),
        v.description('Результат, который дело обещало'),
      ),
      polisId: v.pipe(
        F.uuid('полиса'),
        v.description(
          'Кто управляет делом сейчас: свой полис дела, а нет его — тот, где цель стоит',
        ),
      ),
      goalId: v.pipe(
        v.optional(F.uuid('внешней цели')),
        v.description('Цель, внутри которой прямо стоит эта; нет — верхняя'),
      ),
      ownPolisId: v.pipe(
        v.optional(F.uuid('своего полиса')),
        v.description(
          'Свой полис: это дело — он сам, а не цель в нём; нет — цель',
        ),
      ),
      due: ProjectFields.due,
      goals: v.pipe(
        v.optional(GoalCountVo),
        v.description('Счёт прямых вложенных; нет — внутри их не заводили'),
      ),
      closed: v.pipe(
        v.optional(v.literal(true)),
        v.description('Дело закрыто, чем бы ни кончилось; нет — открыто'),
      ),
      since: moment('заведения', 'Когда дело завели'),
      until: moment('закрытия', 'Когда дело закрыли; нет — открыто'),
    }),
  ),
  errors: [],
});
