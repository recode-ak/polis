import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { SessionArDef } from '../session.ar';
import { WorkFields } from '../session.state';

const WaitingVo = v.object({
  sessions: F.int('Сколько сессий'),
  since: F.timestamp('начала самой ранней такой работы'),
});

/** Только системе: людям о работе говорит «Труд». */
export const GetLiveWorkUcDef = UseCaseDef.define({
  name: 'getLiveWork',
  label: 'Что идёт и ждёт',
  description:
    'Работа названных проектов, которой в «Труде» ещё нет: идёт ли она сейчас, когда двигалась и сколько сессий ждёт. Чей незаконченный ход, ещё неизвестно: он показан у проекта предыдущего хода, а первый — у проекта, в чьём каталоге сессию запустили.',
  type: 'query',
  aggregate: SessionArDef,
  callers: ['system'],
  policy: allowAll,
  input: actionInput({
    projectIds: v.pipe(
      v.array(WorkFields.projectId),
      v.description('О каких проектах спрашивают; ответ один на всех'),
    ),
  }),
  output: v.object({
    running: F.boolean(
      'Идёт ли работа сейчас: последнее движение не старше 15 минут',
    ),
    movedAt: v.pipe(
      v.optional(F.timestamp('последнего движения')),
      v.description(
        'Последнее движение работы, которой в «Труде» ещё нет: у незаконченного хода — когда пришла его последняя часть. Нет — вся работа записана',
      ),
    ),
    waiting: v.pipe(
      v.optional(WaitingVo),
      v.description(
        'Ждёт разбора: сессии, чья принятая работа или поправка её времени ещё не записана. Нет — ничего не ждёт',
      ),
    ),
  }),
  errors: [],
});
