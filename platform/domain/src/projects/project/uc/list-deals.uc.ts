import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ProjectArDef } from '../project.ar';
import { ProjectFields, ProjectState, StageFields } from '../project.state';

/** Для «Отчётности»: чьё дело сейчас и как зовут его стадии. */
export const ListDealsUcDef = UseCaseDef.define({
  name: 'listDeals',
  label: 'Дела под управлением',
  description:
    'Дела с их нынешним именем, управляющим полисом и именами стадий, ушедших из плана тоже. Полиса, polisId, — все, которыми управляет он: открытые, закрытые и закрытые сменой его вида; проекты со своим полисом, стоящие в нём, — не его. Незнакомых дел и полиса в ответе просто нет.',
  type: 'query',
  aggregate: ProjectArDef,
  callers: ['system'],
  policy: allowAll,
  input: v.pipe(
    actionInput({
      polisId: v.pipe(
        v.optional(ProjectState.entries.polisId),
        v.description('Дела, которыми управляет этот полис; нет — projectIds'),
      ),
      projectIds: v.pipe(
        v.optional(v.array(ProjectState.entries.uuid)),
        v.description('Эти дела; нет — назван polisId'),
      ),
    }),
    v.check(
      ({ polisId, projectIds }) => !polisId !== !projectIds,
      'Нужно одно из двух: polisId или projectIds',
    ),
  ),
  output: v.array(
    v.object({
      projectId: ProjectState.entries.uuid,
      name: ProjectFields.name,
      polisId: v.pipe(
        F.uuid('полиса'),
        v.description(
          'Кто управляет делом сейчас: свой полис дела, а нет его — тот, где цель стоит',
        ),
      ),
      goalId: v.pipe(
        v.optional(F.uuid('внешней цели')),
        v.description(
          'Цель, внутри которой стоит эта; нет — верхняя. Вложенных пока не заводят: сейчас поля нет ни у кого',
        ),
      ),
      stages: v.pipe(
        v.array(v.object({ stage: StageFields.stage, name: StageFields.name })),
        v.description('Стадии плана по порядку, затем ушедшие из него'),
      ),
    }),
  ),
  errors: [],
});
