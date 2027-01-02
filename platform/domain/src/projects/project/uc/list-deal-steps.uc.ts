import { actionInput, HappenedField } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectFields, ProjectState } from '../project.state';

/** Шаг вложенной цели: когда и кто. */
const step = (label: string, about: string) =>
  v.pipe(
    v.optional(
      v.object({ at: F.timestamp(label), by: F.uuid('того, кто это сделал') }),
    ),
    v.description(about),
  );

/** Для «Отчётности»: на чём дело стояло в любой миг, видно по этим мигам. */
export const ListDealStepsUcDef = UseCaseDef.define({
  name: 'listDealSteps',
  label: 'Ход дел',
  description:
    'Дела с их ходом: когда завели, начали, сдали, вернули и закрыли, кто ведёт и кто вправе принять. Полисов, polisIds, — все, которыми они управляют, и закрытые; проекты со своим полисом, стоящие в них, — не их. Незнакомых дел и полисов в ответе просто нет.',
  type: 'query',
  aggregate: ProjectArDef,
  callers: ['system'],
  policy: allowAll,
  input: v.pipe(
    actionInput({
      polisIds: v.pipe(
        v.optional(v.array(ProjectState.entries.polisId)),
        v.description(
          'Дела, которыми управляют эти полисы; нет — названы projectIds',
        ),
      ),
      projectIds: v.pipe(
        v.optional(v.array(ProjectState.entries.uuid)),
        v.description('Эти дела; нет — названы polisIds'),
      ),
    }),
    v.check(
      ({ polisIds, projectIds }) => !polisIds !== !projectIds,
      'Нужно одно из двух: polisIds или projectIds',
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
        v.description('Цель, внутри которой прямо стоит эта; нет — верхняя'),
      ),
      ownPolisId: v.pipe(
        v.optional(F.uuid('своего полиса')),
        v.description(
          'Свой полис: это дело — он сам, а не цель в нём; нет — цель',
        ),
      ),
      current: ProjectFields.current,
      due: ProjectFields.due,
      managerId: v.pipe(
        v.optional(ProjectFields.managerId),
        v.description(
          'Кто ведёт цель сейчас; нет — у дела свой полис, ведёт его руководитель',
        ),
      ),
      acceptorIds: v.pipe(
        v.optional(v.array(F.uuid('вправе принять'))),
        v.description(
          'Кто вправе принять вложенную цель сейчас, есть и у закрытой; пусто — некому; нет — цель верхняя',
        ),
      ),
      since: v.pipe(
        v.object({ at: F.timestamp('заведения'), happened: HappenedField }),
        v.description('Когда дело завели'),
      ),
      started: v.pipe(
        v.optional(
          v.object({
            at: F.timestamp('начала'),
            by: v.pipe(
              v.optional(F.uuid('начавшего')),
              v.description('Кто начал; нет — начало приложение'),
            ),
            happened: HappenedField,
          }),
        ),
        v.description(
          'Когда вложенную взяли в работу; нет — впереди или цель верхняя',
        ),
      ),
      submitted: step(
        'сдачи',
        'Последняя сдача вложенной: остаётся и после возврата; нет — не сдавали',
      ),
      returned: step(
        'возврата',
        'Последний возврат вложенной: остаётся и после новой сдачи; нет — не возвращали',
      ),
      closed: v.pipe(
        v.optional(
          v.object({
            at: F.timestamp('закрытия'),
            happened: HappenedField,
            by: v.pipe(
              v.optional(F.uuid('закрывшего')),
              v.description(
                'Кто закрыл, а выполненную вложенную — принял; нет — закрыло приложение',
              ),
            ),
            app: v.pipe(
              v.optional(F.string('Приложение, закрывшее дело')),
              v.description('Нет — закрыл человек'),
            ),
            stopped: v.pipe(
              v.optional(v.literal(true)),
              v.description(
                'Остановлено, отменено или закрыто сменой вида полиса; нет — выполнено',
              ),
            ),
          }),
        ),
        v.description('Когда и кто дело закрыл; нет — открыто'),
      ),
    }),
  ),
  errors: [PolisErrors.NOT_FOUND],
  calls: [GetPolisUcDef, GetParticipantsUcDef],
});
