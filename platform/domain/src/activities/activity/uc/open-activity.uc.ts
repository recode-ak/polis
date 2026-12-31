import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import {
  GetProjectUcDef,
  GetTaskUcDef,
  ProjectErrors,
  TaskErrors,
} from '../../../projects/contract';
import { ActivityArDef } from '../activity.ar';
import { ActivityErrors } from '../activity.errors';
import { ActivityFields, OpenActivityInput } from '../activity.state';

/** Право — хозяин полиса, где стоит дело: его проверяет сама операция. */
const OPEN_ACTIVITY = {
  name: 'openActivity',
  label: 'Завести мероприятие',
  description:
    'Приложение, которое ведёт полис дела, заводит у него мероприятие и зовёт людей; какие бывают виды, решает оно же. Имя приложения берётся из подписи; прочим — ACCESS_DENIED; есть человек за вызовом — он записан как заведший, нет — приложение. Полис называть не надо: у проекта со своим полисом это его полис, у цели и задачи — тот, где они стоят. Дело годится и закрытое, а закрытый полис — нет: POLIS_CLOSED; проект со своим полисом закрывается вместе с ним. Задач людям polis не открывает: это делает приложение, openAppTask. Есть ли названные люди и состоят ли в полисе, не проверяется. Повтор узнаётся по activityId: совпали приложение, дело и вид — это то же мероприятие, opened: false; верна первая запись, прочее, и новые люди, не читается — дозови их inviteToActivity. closed в ответе — уже кончилось; снова не открыть, заведи новое с новым id. Дело, вид, ссылка и роль потом не меняются. Мероприятие видят все, и гость, и стереть его нельзя: чужих тайн в нём не писать.',
  type: 'command',
  aggregate: ActivityArDef,
  callers: ['system'],
  visible: true,
  policy: allowAll,
  rules: [],
  input: OpenActivityInput,
  output: v.object({
    opened: F.boolean('Заведено сейчас; false — уже было'),
    openedAt: ActivityFields.openedAt,
    closed: ActivityFields.closed,
  }),
  errors: [
    ProjectErrors.NOT_FOUND,
    TaskErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    PolisErrors.CLOSED,
    ActivityErrors.ID_TAKEN,
  ],
  emits: [],
} as const;

export const OpenActivityUcDef = UseCaseDef.define({
  ...OPEN_ACTIVITY,
  calls: [GetProjectUcDef, GetTaskUcDef, GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalOpenActivityUcDef = UseCaseDef.define(OPEN_ACTIVITY);
